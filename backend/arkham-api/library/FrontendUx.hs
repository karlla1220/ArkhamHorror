{-# LANGUAGE AllowAmbiguousTypes #-}
{-# LANGUAGE DuplicateRecordFields #-}
{-# LANGUAGE OverloadedRecordDot #-}
{-# LANGUAGE RankNTypes #-}
{-# LANGUAGE ScopedTypeVariables #-}
{-# LANGUAGE TypeApplications #-}
{-# LANGUAGE NoFieldSelectors #-}

{- | Local frontend-ux backend extensions, consolidated into one module so
upstream backend merges touch only one-line hooks in upstream files.

Contains:
  1. @POST /api/v1/arkham/games/:id/preview@ (dry-run preview of a seat's
     pending answers, for enemy-first attacks)
  2. In-app deck upgrade XP preservation helpers (called from @Decks.hs@)
  3. Protocol fixture generator (@--ux-tool ui-fixtures@)
  4. Export step dumper and headless random walker (@--ux-tool dump-dir@,
     @--ux-tool random-walk@)
  5. Spec-suite question dumper (@ARKHAM_QUESTION_DUMP@, called from
     @tests/TestImport.hs@)
  6. CLI dispatcher (@withTool@, called from @app/main.hs@)
-}
module FrontendUx (
  -- * Preview endpoint
  postApiV1ArkhamGamePreviewR,
  PreviewRun (..),
  previewRun,

  -- * In-app deck upgrade XP preservation
  validateUpgradeXp,
  applyUpgradeXp,

  -- * Spec-suite question dump hook
  dumpQuestion,

  -- * CLI tools (invoked via @arkham-api --ux-tool ...@)
  withTool,
  generateUiFixtures,
  dumpExportSteps,
  randomWalkExport,
) where

import Api.Arkham.Epic (lookupGameEvent)
import Api.Arkham.Export (ArkhamExport (..), ArkhamGameExportData (..))
import Api.Arkham.Helpers (GameApp (..), gameIdToText, runGameApp)
import Api.Handler.Arkham.Games.Shared (epicSyncMessages)
import Arkham.Ability.Type (AbilityType)
import Arkham.Card.CardCode (CardCode (..))
import Arkham.Card.Id (unsafeMakeCardId)
import Arkham.Classes.Entity (attr, overAttrs)
import Arkham.Classes.HasQueue (newQueue, pushAll)
import Arkham.Entities (investigatorsL)
import Arkham.Game (Game (..), PublicGame (..), RunObservers (..), entitiesL, runMessages)
import Arkham.Game.Diff (diff, patchValueWithRecovery)
import Arkham.Id
import Arkham.Investigator.Types (Investigator, investigatorSpentXp, investigatorXp, spentXpL)
import Arkham.Log.Narrator (emptyNarrator, flushNarrator)
import Arkham.Message (Message (ClearUI, Noop, SetActivePlayer))
import Arkham.Question (AmountChoice (..), PaymentAmountChoice (..), Question (..), ReadChoices (..), UI (..))
import Arkham.Queue (queueToRef)
import Arkham.SkillTest.Base (SkillTest)
import Arkham.Source (Source (AssetSource))
import Arkham.Target (Target)
import Control.Exception (evaluate)
import Control.Lens ((%~), (.~))
import Control.Monad.Random (StdGen, mkStdGen, randomR)
import Control.Monad.State.Strict qualified as State
import Data.Aeson qualified as Aeson
import Data.Aeson.Key qualified as AesonKey
import Data.Aeson.KeyMap qualified as KeyMap
import Data.Aeson.Patch qualified as Patch
import Data.Aeson.Pointer qualified as Pointer
import Data.ByteString.Lazy qualified as BSL
import Data.Char (intToDigit)
import Data.Data (Constr, Data, DataRep (..), DataType)
import Data.Data qualified as Data
import Data.List (minimumBy)
import Data.Map.Strict qualified as Map
import Data.Set qualified as Set
import Data.Text qualified as T
import Data.UUID (UUID)
import Data.UUID qualified as UUID
import Database.Esqueleto.Experimental hiding (update, (=.))
import Entity.Answer (
  AmountsResponse (..),
  Answer (..),
  PaymentAmountsResponse (..),
  QuestionResponse (..),
  Reply (..),
  answerPlayer,
  handleAnswerPure,
 )
import Entity.Arkham.Step
import Import hiding (Value, delete, exists, on, (==.))
import System.IO (hPutStrLn)
import System.IO.Unsafe (unsafePerformIO)
import UnliftIO.Exception (handleAny, try)
import UnliftIO.Timeout (timeout)

--------------------------------------------------------------------------------
-- 1. POST /api/v1/arkham/games/:id/preview
--------------------------------------------------------------------------------

{- | Dry run of the caller's own pending question, for "pick the enemy, then the
attack": the engine asks for the attack first and the enemy only after paying
for it, so the client asks here which enemies each attack would offer.

Each run answers its answers in turn on a throwaway copy of the game and
returns the caller's next question. Nothing is persisted or sent: no logger,
no observers, no narrator, no Epic delta (shared counters are synced in
read-only, as a real action does). A run that touches a hidden zone (a deck,
the chaos bag, set-aside or found cards) answers "hidden" instead of a
question, so a preview can never look past a shuffle, a draw or a reveal.
-}
data PreviewRequest = PreviewRequest
  { step :: Maybe Int
  -- ^ The step the client is looking at, if it knows it; a different one answers
  -- "stale". The first answer's questionVersion catches the same thing anyway.
  , runs :: [[Answer]]
  }
  deriving stock (Show, Generic)
  deriving anyclass FromJSON

data PreviewRun = PreviewRun
  { status :: Text
  -- ^ "ok", "stale", or "unknown" (with a reason)
  , reason :: Maybe Text
  , question :: Maybe (Question Message)
  , skillTest :: Maybe SkillTest
  }
  deriving stock (Show, Generic)
  deriving anyclass ToJSON

data PreviewResponse = PreviewResponse
  { step :: Int
  , results :: [PreviewRun]
  }
  deriving stock (Show, Generic)
  deriving anyclass ToJSON

previewUnknown :: Text -> PreviewRun
previewUnknown why = PreviewRun "unknown" (Just why) Nothing Nothing

previewMaxRuns, previewMaxAnswers, previewTimeoutMicros :: Int
previewMaxRuns = 16
previewMaxAnswers = 4
previewTimeoutMicros = 3 * 1000000

-- JSON keys whose contents a player must not learn ahead of time.
previewHiddenKeys :: [Text]
previewHiddenKeys =
  ["deck", "encounterDeck", "decks", "chaosTokens", "revealedChaosTokens", "setAsideCards", "foundCards"]

patchTouchesHidden :: Patch.Patch -> Bool
patchTouchesHidden (Patch.Patch ops) = any (any hiddenStep . Pointer.pointerPath) (concatMap pointers ops)
 where
  pointers = \case
    Patch.Mov to from' -> [to, from']
    Patch.Cpy to from' -> [to, from']
    op -> [Patch.changePointer op]
  hiddenStep = \case
    Pointer.OKey k -> AesonKey.toText k `elem` previewHiddenKeys
    Pointer.AKey _ -> False

-- Only plain choices: a Raw message or a deck/campaign answer is not a preview.
previewableAnswer :: Answer -> Bool
previewableAnswer = \case
  Answer {} -> True
  AmountsAnswer {} -> True
  PaymentAmountsAnswer {} -> True
  _ -> False

previewRun :: Text -> PlayerId -> [Message] -> Game -> [Message] -> [Answer] -> IO PreviewRun
previewRun gameLabel me syncMsgs game0 queue0 answers0 =
  handleAny (\e -> pure $ previewUnknown ("error: " <> tshow e)) $ go game0 queue0 answers0
 where
  go g _ [] = pure case Map.lookup me (gameQuestion g) of
    Nothing -> previewUnknown "the next question is not yours"
    Just q -> PreviewRun "ok" Nothing (Just q) (gameSkillTest g)
  go g queue (answer : rest)
    | not (previewableAnswer answer) = pure $ previewUnknown "not a previewable answer"
    | maybe False (/= me) (answerPlayer answer) = pure $ previewUnknown "not your seat"
    | not (Map.member me (gameQuestion g)) = pure $ previewUnknown "no question for you"
    | otherwise =
        handleAnswerPure g me answer >>= \case
          Unhandled "Stale question" -> pure $ PreviewRun "stale" (Just "Stale question") Nothing Nothing
          Unhandled why -> pure $ previewUnknown ("answer rejected: " <> why)
          Handled answerMessages -> do
            let
              active = gameActivePlayerId g
              messages =
                [SetActivePlayer me | active /= me]
                  <> answerMessages
                  <> [SetActivePlayer active | active /= me]
            gameRef <- newIORef g
            queueRef <- newQueue ((ClearUI : syncMsgs <> messages) <> queue)
            genRef <- newIORef $ mkStdGen (gameSeed g)
            finished <- timeout previewTimeoutMicros do
              runGameApp (GameApp gameRef queueRef genRef (\_ -> pure ()) Nothing) do
                runMessages gameLabel (RunObservers Nothing Nothing)
            case finished of
              Nothing -> pure $ previewUnknown "timeout"
              Just () -> do
                g' <- readIORef gameRef
                if patchTouchesHidden (diff g g')
                  then pure $ previewUnknown "hidden"
                  else do
                    queue' <- readIORef (queueToRef queueRef)
                    go g' queue' rest

postApiV1ArkhamGamePreviewR :: ArkhamGameId -> Handler PreviewResponse
postApiV1ArkhamGamePreviewR gameId = do
  userId <- getRequestUserId
  -- Every seat this user holds: a multihanded solo game gives one user two, and the
  -- run belongs to whichever of them its first answer names.
  seats <- runDB $ select do
    players <- from $ table @ArkhamPlayer
    where_ $ players.userId ==. val userId
    where_ $ players.arkhamGameId ==. val gameId
    pure players.id
  when (null seats) notFound
  PreviewRequest {step = seenStep, runs = requested} <- requireCheckJsonBody
  g <- runDB $ get404 gameId
  let currentStep = g.step
  if maybe False (/= currentStep) seenStep
    then pure $ PreviewResponse currentStep (map (const $ PreviewRun "stale" Nothing Nothing Nothing) requested)
    else do
      mLastStep <- runDB $ getBy $ UniqueStep gameId currentStep
      mEpicCtx <- runDB $ lookupGameEvent gameId
      let
        queue = maybe [] (choiceMessages . arkhamStepChoice . entityVal) mLastStep
        syncMsgs = maybe [] (\(Entity _ event, grp) -> epicSyncMessages grp (arkhamEpicEventSharedState event)) mEpicCtx
        mine = map (coerce . unValue) seats :: [PlayerId]
        asking = gameQuestion g.currentData
        seatFor = \case
          answer : _ | Just pid <- answerPlayer answer -> if pid `elem` mine then Just pid else Nothing
          _ -> find (`Map.member` asking) mine <|> headMay mine
      results <-
        liftIO $ forM (take previewMaxRuns requested) \answers -> case seatFor answers of
          Nothing -> pure $ previewUnknown "not your seat"
          Just me -> previewRun (gameIdToText gameId) me syncMsgs g.currentData queue (take previewMaxAnswers answers)
      pure PreviewResponse {step = currentStep, results = results}

--------------------------------------------------------------------------------
-- 2. In-app deck upgrade XP preservation (called from Api.Handler.Arkham.Decks)
--------------------------------------------------------------------------------

{- | Check optional @xpSpent@ sent by an in-app deck upgrade. Without it, the
upgrade spends all XP as ArkhamDB and arkham.build expect.
-}
validateUpgradeXp :: Maybe Int -> Investigator -> Maybe Text
validateUpgradeXp mSpent investigatorEntity = case mSpent of
  Just n
    | n < 0 || n > attr investigatorXp investigatorEntity - attr investigatorSpentXp investigatorEntity ->
        Just "The upgrade costs more XP than the investigator has"
  _ -> Nothing

{- | Keep unspent XP after an in-app upgrade of the same investigator: the
engine marks all XP spent, so restore @spentXp@ to @previous + xpSpent@.
-}
applyUpgradeXp :: Maybe Int -> InvestigatorId -> Investigator -> Bool -> Game -> Game
applyUpgradeXp mSpent investigatorId investigatorEntity isSameInv = case mSpent of
  Just n
    | isSameInv ->
        entitiesL . investigatorsL
          %~ Map.adjust
            (overAttrs (spentXpL .~ attr investigatorSpentXp investigatorEntity + n))
            investigatorId
  _ -> id

--------------------------------------------------------------------------------
-- 3. Shared question shape + spec-suite dumper (ARKHAM_QUESTION_DUMP)
--------------------------------------------------------------------------------

{- | What the HUD routes on, for keeping one state per shape: each seat's
question wrappers and every choice's UI tag with its ability type or target,
plus whether a skill test is running.
-}
questionShape :: Game -> String
questionShape g =
  intercalate " "
    ( show (isJust (gameSkillTest g))
        : Set.toList (foldMap (Set.fromList . wrappers . Aeson.toJSON) (toList (gameQuestion g)))
    )
 where
  wrappers = \case
    Aeson.Object o -> tagOf o : maybe [] wrappers (KeyMap.lookup "question" o) <> concatMap choice (choicesOf o)
    _ -> []
  choicesOf o = [c | k <- ["choices", "groups"], Just (Aeson.Array a) <- [KeyMap.lookup k o], x <- toList a, c <- cells x]
  cells = \case
    Aeson.Array a -> toList a
    x -> [x]
  choice = \case
    Aeson.Object c -> ["  " <> tagOf c <> detail c]
    _ -> []
  detail c = case (KeyMap.lookup "ability" c, KeyMap.lookup "target" c) of
    (Just (Aeson.Object a), _) | Just (Aeson.Object t) <- KeyMap.lookup "type" a -> ":" <> tagOf t
    (_, Just (Aeson.Object t)) -> ":" <> tagOf t
    _ -> ""
  tagOf o = case KeyMap.lookup "tag" o of
    Just (Aeson.String t) -> T.unpack t
    _ -> "?"

data SpecDump = SpecDump FilePath (IORef (Set.Set String))

specDump :: Maybe SpecDump
specDump = unsafePerformIO $ lookupEnv "ARKHAM_QUESTION_DUMP" >>= traverse \dir -> SpecDump dir <$> newIORef mempty
{-# NOINLINE specDump #-}

{- | @ARKHAM_QUESTION_DUMP=<dir>@: write each question shape a spec reaches for
the first time as the @PublicGame@ the client receives, for
@frontend/harness/corpus/triage.mjs@.
-}
dumpQuestion :: Game -> IO ()
dumpQuestion g = case specDump of
  Just (SpecDump dir seen) | not (null (gameQuestion g)) -> do
    let key = questionShape g
    -- the file number comes from the same atomic update, so parallel specs never share a file
    (isNew, n) <- atomicModifyIORef' seen \s -> let s' = Set.insert key s in (s', (Set.notMember key s, Set.size s'))
    when isNew $ Aeson.encodeFile (dir <> "/" <> show n <> "-spec.json") (PublicGame ("spec" :: Text) "spec" [] g)
  _ -> pure ()

--------------------------------------------------------------------------------
-- 4. Protocol fixture generator (--ux-tool ui-fixtures <out.json>)
--------------------------------------------------------------------------------

-- | 00000000-0000-4000-8000-0000000000NN: one per id kind, swapped by the gallery.
marker :: Int -> UUID
marker n = fromMaybe UUID.nil (UUID.fromText (T.pack ("00000000-0000-4000-8000-0000000000" <> hex2 n)))
 where
  hex2 x = [intToDigit (x `div` 16), intToDigit (x `mod` 16)]

fixtureOverride :: forall d. Data d => Maybe d
fixtureOverride =
  asum
    [ Data.cast Noop
    , Data.cast ([] :: [Message])
    , Data.cast allUI
    , Data.cast [allUI]
    , Data.cast (AssetSource (AssetId (marker 0xa1)))
    , Data.cast (EnemyId (marker 0xe1))
    , Data.cast (LocationId (marker 0x11))
    , Data.cast (AssetId (marker 0xa1))
    , Data.cast (EventId (marker 0xe2))
    , Data.cast (SkillId (marker 0x51))
    , Data.cast (TreacheryId (marker 0x71))
    , Data.cast (EffectId (marker 0xef))
    , Data.cast (unsafeMakeCardId (marker 0xc1))
    , Data.cast (PlayerId (marker 0xb1))
    , Data.cast (marker 0x01)
    , Data.cast (InvestigatorId (CardCode "@investigator"))
    , Data.cast (ActId (CardCode "@act"))
    , Data.cast (AgendaId (CardCode "@agenda"))
    , Data.cast (CardCode "01006")
    , Data.cast ("sample" :: Text)
    , Data.cast (1 :: Int)
    ]

sampleValue :: forall d. Data d => Int -> d
sampleValue depth = fromMaybe (structural depth) fixtureOverride

-- | Proxy-based 'Data.dataTypeOf' without using Relude's deprecated 'undefined'.
dataTypeOfProxy :: forall d. Data d => DataType
dataTypeOfProxy = Data.dataTypeOf (error "dataTypeOfProxy" :: d)

structural :: forall d. Data d => Int -> d
structural depth
  | depth > 40 = error (T.pack ("sample recursion too deep at " <> Data.dataTypeName ty))
  | otherwise = case Data.dataTypeRep ty of
      AlgRep cons -> buildWith depth (pick cons)
      IntRep -> Data.fromConstr (Data.mkIntegralConstr ty (0 :: Int))
      FloatRep -> Data.fromConstr (Data.mkRealConstr ty (0 :: Double))
      CharRep -> Data.fromConstr (Data.mkCharConstr ty 'x')
      NoRep -> error (T.pack ("no sample for " <> Data.dataTypeName ty))
 where
  ty = dataTypeOfProxy @d
  pick cons = case (isListType ty, depth < 4, cons) of
    (True, True, [_, cell]) -> cell
    (_, True, c : _) -> c
    _ -> minimumBy (comparing (constrArity (Proxy @d))) cons

isListType :: DataType -> Bool
isListType ty = map Data.showConstr (Data.dataTypeConstrs ty) == ["[]", "(:)"]

-- | Fill a constructor's fields; a list cell's tail is always empty.
buildWith :: forall d. Data d => Int -> Constr -> d
buildWith depth c = State.evalState (Data.fromConstrM field c) (0 :: Int)
 where
  listCell = isListType (Data.constrType c)
  field :: forall e. Data e => State.State Int e
  field = do
    i <- State.get
    State.put (i + 1)
    pure
      if listCell && i == 1
        then Data.fromConstr (Data.indexConstr (dataTypeOfProxy @e) 1)
        else sampleValue (depth + 1)

newtype Arity r = Arity Int

constrArity :: forall d. Data d => Proxy d -> Constr -> Int
constrArity _ c = let Arity n = (Data.gunfold (\(Arity k) -> Arity (k + 1)) (\_ -> Arity 0) c :: Arity d) in n

samplesOf :: forall d. Data d => [d]
samplesOf = map (buildWith 0) (Data.dataTypeConstrs (dataTypeOfProxy @d))

allUI :: [UI Message]
allUI = samplesOf

encodeAllSamples :: forall d. (Data d, ToJSON d) => String -> IO ([Aeson.Value], [String])
encodeAllSamples kind = do
  rs <- forM (Data.dataTypeConstrs (dataTypeOfProxy @d)) \c -> do
    r <- try @IO @SomeException (evaluate (forceValue (Aeson.toJSON (buildWith 0 c :: d))))
    pure case r of
      Left e -> Left (kind <> "." <> Data.showConstr c <> ": " <> takeWhile (/= '\n') (show e))
      Right v -> Right v
  pure ([v | Right v <- rs], [e | Left e <- rs])
 where
  forceValue v = BSL.length (Aeson.encode v) `seq` v

wireTag :: Aeson.Value -> Aeson.Value
wireTag = \case
  Aeson.Object o -> fromMaybe Aeson.Null (KeyMap.lookup "tag" o)
  _ -> Aeson.Null

{- | Emit one JSON sample per constructor of Question, UI, AbilityType, Target,
encoded by the real Aeson instances, plus each type's wire tags.
-}
generateUiFixtures :: FilePath -> IO ()
generateUiFixtures out = do
  (questions, qe) <- encodeAllSamples @(Question Message) "Question"
  (uis, ue) <- encodeAllSamples @(UI Message) "UI"
  (abilityTypes, ae) <- encodeAllSamples @AbilityType "AbilityType"
  (targets, te) <- encodeAllSamples @Target "Target"
  let errors = qe <> ue <> ae <> te
  unless (null errors) $ die ("samples failed:\n" <> intercalate "\n" errors)
  let section vs = Aeson.object ["tags" .= map wireTag vs, "samples" .= vs]
  BSL.writeFile out
    $ Aeson.encode
    $ Aeson.object
      [ "question" .= section questions
      , "ui" .= section uis
      , "abilityType" .= section abilityTypes
      , "target" .= section targets
      ]
  hPutStrLn stderr
    $ "wrote "
      <> out
      <> ": "
      <> show (length questions, length uis, length abilityTypes, length targets)
      <> " (Question, UI, AbilityType, Target)"

--------------------------------------------------------------------------------
-- 5. Export step dumper & headless random walker (--ux-tool dump-dir / random-walk)
--------------------------------------------------------------------------------

applyUndo :: Either String Aeson.Value -> ArkhamStep -> Either String Aeson.Value
applyUndo (Left e) _ = Left e
applyUndo (Right v) step =
  case patchValueWithRecovery v (choicePatchDown (arkhamStepChoice step)) of
    Aeson.Error e -> Left $ "step " <> show (arkhamStepStep step) <> ": " <> e
    Aeson.Success v' -> Right v'

{- | Rebuild every retained step's recorded state from undo patches and write
each step waiting on a question as @DIR/step-N.json@ (@PublicGame@).
-}
dumpExportSteps :: FilePath -> FilePath -> IO ()
dumpExportSteps exportPath dir = do
  ArkhamExport {aeCampaignData = ArkhamGameExportData {..}} <-
    either (die . ("Failed to parse export: " <>)) pure
      =<< Aeson.eitherDecodeFileStrict' exportPath
  let stepsDesc = sortOn (Down . arkhamStepStep) agedSteps
      states = zip (agedStep : map (subtract 1 . arkhamStepStep) stepsDesc) (scanl applyUndo (Right (Aeson.toJSON agedCurrentData)) stepsDesc)
  forM_ states \case
    (n, Right v)
      | Aeson.Success (g :: Game) <- Aeson.fromJSON v
      , not (null (gameQuestion g)) ->
          BSL.writeFile (dir <> "/step-" <> show n <> ".json") (Aeson.encode (PublicGame ("replay" :: Text) "replay" [] g))
    _ -> pure ()

{- | Answer up to @limit@ questions at random from an export's latest state
using the server's answer path, writing each newly-seen question shape to
@mDumpDir@ as @walk-K.json@ (and @crash-K.json@ on engine exceptions).
-}
randomWalkExport :: FilePath -> Int -> Int -> Maybe FilePath -> IO ()
randomWalkExport exportPath maxSteps seed mDumpDir = do
  ArkhamExport {aeCampaignData = ArkhamGameExportData {..}} <-
    either (die . ("Failed to parse export: " <>)) pure
      =<< Aeson.eitherDecodeFileStrict' exportPath
  let resumeQueue =
        case filter ((== agedStep) . arkhamStepStep) agedSteps of
          (s : _) -> choiceMessages (arkhamStepChoice s)
          _ -> []
  narratorRef <- newIORef emptyNarrator
  let observers ref = RunObservers {observeMessage = Nothing, observeNarration = Just ref}
  gameRef <- newIORef agedCurrentData
  queueRef <- newQueue resumeQueue
  genRef <- newIORef (mkStdGen agedCurrentData.gameSeed)
  let app = GameApp gameRef queueRef genRef (const (pure ())) Nothing
  seen <- newIORef (mempty :: Set.Set String)
  let writeState label g = forM_ mDumpDir \dir ->
        BSL.writeFile (dir <> "/" <> label <> ".json") (Aeson.encode (PublicGame ("walk" :: Text) "walk" [] g))
      dumpNew label = do
        g <- readIORef gameRef
        isNew <- atomicModifyIORef' seen \s ->
          let k = questionShape g
           in (Set.insert k s, not (null (gameQuestion g)) && Set.notMember k s)
        when isNew (writeState label g)
      firstHandled _ _ [] = pure Nothing
      firstHandled g pid (a : as) =
        handleAnswerPure g pid a >>= \case
          Handled msgs -> pure (Just (a, msgs))
          Unhandled _ -> firstHandled g pid as
      walk :: StdGen -> Int -> IO ()
      walk gen k
        | k >= maxSteps = hPutStrLn stderr ("random-walk: answered " <> show k)
        | otherwise = do
            g <- readIORef gameRef
            case Map.toList (gameQuestion g) of
              [] -> hPutStrLn stderr ("random-walk: no question left after " <> show k <> " answers")
              seats -> do
                let (i, gen1) = randomR (0, length seats - 1) gen
                    (j, gen2) = randomR (0, 1000 :: Int) gen1
                    -- every seat, from a random one: some asks (a lead-only Read) only one seat can answer
                    tryFrom = \case
                      [] -> pure Nothing
                      (pid, q) : rest -> do
                        let cands = walkAnswers pid q
                            r = if null cands then 0 else j `mod` length cands
                        firstHandled g pid (drop r cands <> take r cands) >>= \case
                          Just (a, msgs) -> pure (Just (pid, a, msgs))
                          Nothing -> tryFrom rest
                tryFrom (drop i seats <> take i seats) >>= \case
                  Nothing ->
                    hPutStrLn stderr ("random-walk: stuck at " <> intercalate " " [takeWhile (/= ' ') (show q) | (_, q) <- seats] <> " after " <> show k <> " answers")
                  Just (pid, a, msgs) -> do
                    let activePid = gameActivePlayerId g
                    runGameApp app
                      $ pushAll
                      $ ClearUI : [SetActivePlayer pid | activePid /= pid] <> msgs <> [SetActivePlayer activePid | activePid /= pid]
                    try @IO @SomeException (runGameApp app (runMessages "headless" (observers narratorRef) >> flushNarrator narratorRef)) >>= \case
                      Left e -> do
                        hPutStrLn stderr ("random-walk: engine error on answer " <> show (k + 1) <> " " <> show a <> ": " <> show e)
                        writeState ("crash-" <> show (k + 1)) g
                      Right _ -> dumpNew ("walk-" <> show (k + 1)) >> walk gen2 (k + 1)
  dumpNew "walk-0"
  walk (mkStdGen seed) 0

{- | Every answer worth trying for one seat's question: each choice index, or
for amount pickers all-minimum and all-maximum. Empty for the screens that
need the database or a person (decks, campaign settings, destiny, exchanges).
-}
walkAnswers :: PlayerId -> Question Message -> [Answer]
walkAnswers pid = \case
  QuestionLabel _ _ q -> walkAnswers pid q
  QuestionWithSource _ _ q -> walkAnswers pid q
  PayCostQuestion _ q -> walkAnswers pid q
  PickScenarioSettings -> [StandaloneSettingsAnswer []]
  ChooseAmounts _ _ cs _ ->
    [AmountsAnswer (AmountsResponse (Map.fromList [(cid, pick mn mx) | AmountChoice cid _ mn mx <- cs]) Nothing (Just pid)) | pick <- [const, flip const]]
  ChoosePaymentAmounts _ _ cs ->
    [PaymentAmountsAnswer (PaymentAmountsResponse (Map.fromList [(cid, pick mn mx) | PaymentAmountChoice cid _ mn mx _ _ <- cs]) Nothing (Just pid)) | pick <- [const, flip const]]
  q -> [Answer (QuestionResponse i (Just pid) Nothing) | i <- indices q]
 where
  indices q = case uis q of
    Just cs -> [i | (i, c) <- zip [0 ..] cs, pickable c]
    Nothing -> [0 .. others q - 1]
  pickable = \case
    InvalidLabel {} -> False
    Info {} -> False
    _ -> True
  uis = \case
    ChooseOne cs -> Just cs
    PlayerWindowChooseOne cs -> Just cs
    WindowChooseOne cs -> Just cs
    ChooseOneFromEach gs -> Just (concat gs)
    ChooseN _ cs -> Just cs
    ChooseSome cs -> Just cs
    ChooseSome1 _ cs -> Just cs
    ChooseUpToN _ cs -> Just cs
    ChooseOneAtATime cs -> Just cs
    ChooseOneAtATimeWithAuto _ cs -> Just cs
    PickSupplies _ _ cs _ -> Just cs
    Read _ rc _ -> Just case rc of
      BasicReadChoices cs -> cs
      BasicReadChoicesN _ cs -> cs
      BasicReadChoicesUpToN _ cs -> cs
      LeadInvestigatorMustDecide cs -> cs
    _ -> Nothing
  others = \case
    ChooseFromCollection _ _ codes -> length codes
    ChooseOneWizard _ ws _ _ -> length ws
    DropDown os -> length os
    _ -> 0

--------------------------------------------------------------------------------
-- 6. CLI dispatcher (called from app/main.hs)
--------------------------------------------------------------------------------

{- | Wrap @appMain@ so @arkham-api --ux-tool <subcommand> ...@ runs local
frontend-ux tooling without adding separate executables to @package.yaml@.
-}
withTool :: IO () -> IO ()
withTool fallback =
  getArgs >>= \case
    "--ux-tool" : "ui-fixtures" : [out] -> generateUiFixtures out >> exitSuccess
    "--ux-tool" : "dump-dir" : [exportPath, dir] -> dumpExportSteps exportPath dir >> exitSuccess
    "--ux-tool" : "random-walk" : exportPath : rest -> parseWalk rest 400 0 Nothing >>= \(n, s, d) -> randomWalkExport exportPath n s d >> exitSuccess
    "--ux-tool" : _ -> die toolUsage
    _ -> fallback
 where
  parseWalk [] n s d = pure (n, s, d)
  parseWalk ("--steps" : v : xs) _ s d = parseInt "--steps" v >>= \n -> parseWalk xs n s d
  parseWalk ("--seed" : v : xs) n _ d = parseInt "--seed" v >>= \s -> parseWalk xs n s d
  parseWalk ("--dump-dir" : dir : xs) n s _ = parseWalk xs n s (Just dir)
  parseWalk (x : _) _ _ _ = die ("Unexpected --ux-tool random-walk argument: " <> x <> "\n" <> toolUsage)
  parseInt flag v = case reads v of
    [(k, "")] -> pure k
    _ -> die (flag <> " expects an integer, got: " <> v)
  toolUsage =
    intercalate "\n"
      [ "Usage:"
      , "  arkham-api --ux-tool ui-fixtures <out.json>"
      , "  arkham-api --ux-tool dump-dir <export.json> <dir>"
      , "  arkham-api --ux-tool random-walk <export.json> [--steps N] [--seed S] [--dump-dir DIR]"
      ]
