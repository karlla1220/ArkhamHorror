{-# LANGUAGE RankNTypes #-}
{-# LANGUAGE ScopedTypeVariables #-}
{-# LANGUAGE TypeApplications #-}

{- | Emits one JSON sample per constructor of the types the frontend HUD
interprets (Question, UI, AbilityType, Target), encoded by the real Aeson
instances, plus each type's wire tags.

  arkham-ui-fixtures <out.json>

The output is frontend/tests/fixtures/protocol/samples.json, read by
frontend/tests/protocolFixtures.test.mjs and the dev HUD gallery
(Game.vue ?hudFixture). Regenerate it with `make ui-fixtures` in backend/.

Samples are built through 'Data', so a new constructor gets a sample without
touching this file: each field takes the first constructor of its type (lists
get one element near the top, none deeper; past a depth the smallest
constructor wins so recursion ends). Ids are fixed markers the gallery swaps
for entities on a real board; every question lists one choice of every UI.
-}
module Main where

import Arkham.Ability.Type (AbilityType)
import Arkham.Card.CardCode (CardCode (..))
import Arkham.Card.Id (unsafeMakeCardId)
import Arkham.Id
import Arkham.Message (Message (Noop))
import Arkham.Question (Question, UI)
import Arkham.Source (Source (AssetSource))
import Arkham.Target (Target)
import Control.Exception (SomeException, evaluate, try)
import Control.Monad (forM, unless)
import Control.Monad.State.Strict (State, evalState, get, put)
import Data.Aeson (ToJSON, Value (..), encode, object, toJSON, (.=))
import Data.Aeson.KeyMap qualified as KeyMap
import Data.ByteString.Lazy qualified as BSL
import Data.Data
import Data.Foldable (asum)
import Data.List (minimumBy)
import Data.Maybe (fromMaybe)
import Data.Ord (comparing)
import Data.Text (Text)
import Data.Text qualified as T
import Data.UUID (UUID)
import Data.UUID qualified as UUID
import System.Environment (getArgs)
import System.Exit (die)
import System.IO (hPutStrLn, stderr)
import Prelude

-- | 00000000-0000-4000-8000-0000000000NN: one per id kind, swapped by the gallery.
marker :: Int -> UUID
marker n = fromMaybe UUID.nil (UUID.fromText (T.pack ("00000000-0000-4000-8000-0000000000" <> hex2 n)))
 where
  hex2 x = let s = "0123456789abcdef" in [s !! (x `div` 16), s !! (x `mod` 16)]

override :: forall d. Data d => Maybe d
override =
  asum
    [ cast Noop
    , cast ([] :: [Message])
    , cast allUI
    , cast [allUI]
    , cast (AssetSource (AssetId (marker 0xa1)))
    , cast (EnemyId (marker 0xe1))
    , cast (LocationId (marker 0x11))
    , cast (AssetId (marker 0xa1))
    , cast (EventId (marker 0xe2))
    , cast (SkillId (marker 0x51))
    , cast (TreacheryId (marker 0x71))
    , cast (EffectId (marker 0xef))
    , cast (unsafeMakeCardId (marker 0xc1))
    , cast (PlayerId (marker 0xb1))
    , cast (marker 0x01)
    , cast (InvestigatorId (CardCode "@investigator"))
    , cast (ActId (CardCode "@act"))
    , cast (AgendaId (CardCode "@agenda"))
    , cast (CardCode "01006")
    , cast ("sample" :: Text)
    , cast (1 :: Int)
    ]

sample :: forall d. Data d => Int -> d
sample depth = fromMaybe (structural depth) override

structural :: forall d. Data d => Int -> d
structural depth
  | depth > 40 = error ("sample recursion too deep at " <> dataTypeName ty)
  | otherwise = case dataTypeRep ty of
      AlgRep cons -> buildWith depth (pick cons)
      IntRep -> fromConstr (mkIntegralConstr ty (0 :: Int))
      FloatRep -> fromConstr (mkRealConstr ty (0 :: Double))
      CharRep -> fromConstr (mkCharConstr ty 'x')
      NoRep -> error ("no sample for " <> dataTypeName ty)
 where
  ty = dataTypeOf (undefined :: d)
  pick cons = case (isList ty, depth < 4, cons) of
    (True, True, [_, cell]) -> cell
    (_, True, c : _) -> c
    _ -> minimumBy (comparing (arity (Proxy @d))) cons

isList :: DataType -> Bool
isList ty = map showConstr (dataTypeConstrs ty) == ["[]", "(:)"]

-- | Fill a constructor's fields; a list cell's tail is always empty.
buildWith :: forall d. Data d => Int -> Constr -> d
buildWith depth c = evalState (fromConstrM field c) (0 :: Int)
 where
  listCell = isList (constrType c)
  field :: forall e. Data e => State Int e
  field = do
    i <- get
    put (i + 1)
    pure
      if listCell && i == 1
        then fromConstr (indexConstr (dataTypeOf (undefined :: e)) 1)
        else sample (depth + 1)

newtype Arity r = Arity Int

arity :: forall d. Data d => Proxy d -> Constr -> Int
arity _ c = let Arity n = (gunfold (\(Arity k) -> Arity (k + 1)) (\_ -> Arity 0) c :: Arity d) in n

samplesOf :: forall d. Data d => [d]
samplesOf = map (buildWith 0) (dataTypeConstrs (dataTypeOf (undefined :: d)))

allUI :: [UI Message]
allUI = samplesOf

-- | Encode every sample, naming the ones whose construction or encoding fails.
encodeAll :: forall d. (Data d, ToJSON d) => String -> IO ([Value], [String])
encodeAll kind = do
  rs <- forM (dataTypeConstrs (dataTypeOf (undefined :: d))) \c -> do
    r <- try (evaluate (forceValue (toJSON (buildWith 0 c :: d))))
    pure case r of
      Left (e :: SomeException) -> Left (kind <> "." <> showConstr c <> ": " <> takeWhile (/= '\n') (show e))
      Right v -> Right v
  pure ([v | Right v <- rs], [e | Left e <- rs])
 where
  forceValue v = BSL.length (encode v) `seq` v

wireTag :: Value -> Value
wireTag = \case
  Object o -> fromMaybe Null (KeyMap.lookup "tag" o)
  _ -> Null

main :: IO ()
main = do
  out <- getArgs >>= \case
    [f] -> pure f
    _ -> die "usage: arkham-ui-fixtures <out.json>"
  (questions, qe) <- encodeAll @(Question Message) "Question"
  (uis, ue) <- encodeAll @(UI Message) "UI"
  (abilityTypes, ae) <- encodeAll @AbilityType "AbilityType"
  (targets, te) <- encodeAll @Target "Target"
  let errors = qe <> ue <> ae <> te
  unless (null errors) $ die ("samples failed:\n" <> unlines errors)
  let section vs = object ["tags" .= map wireTag vs, "samples" .= vs]
  BSL.writeFile out
    $ encode
    $ object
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
