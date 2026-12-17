{-# LANGUAGE OverloadedRecordDot #-}

module FrontendUxSpec (spec) where

import Arkham.Ability (Ability)
import Arkham.Asset.Cards qualified as Assets
import Arkham.Classes.HasGame (getGame)
import Arkham.Log
import Arkham.Log.Narrator (narrationFor)
import Arkham.Treachery.CardDefs.NightOfTheZealot qualified as Treacheries
import Arkham.Window (defaultWindows)
import Entity.Answer (Answer (Answer), QuestionResponse (..))
import FrontendUx (PreviewRun (..), previewRun)
import TestImport.New

narrate :: Message -> TestAppT LogEntry
narrate message = case narrationFor message of
  Nothing -> error "Expected a narrator handler"
  Just renderEntry -> renderEntry >>= maybe (error "Expected a narrated entry") pure

previewFight :: Investigator -> Ability -> [Int] -> TestAppT (Text, Maybe [EnemyId])
previewFight self ab follow = do
  pid <- getPlayer (toId self)
  let iid = toId self
  overTest \g ->
    g
      { gameQuestion = singletonMap pid (ChooseOne [AbilityLabel iid ab (defaultWindows iid) [] []])
      }
  g <- getGame
  let pick k = Answer QuestionResponse {qrChoice = k, qrPlayerId = Just pid, qrQuestionVersion = Nothing}
  run' <- liftIO $ previewRun "preview-spec" pid [] g [] (pick 0 : map pick follow)
  pure (run'.status, fightTargetsOf <$> run'.question)

fightTargetsOf :: Question Message -> [EnemyId]
fightTargetsOf = \case
  ChooseOne choices -> [eid | label <- choices, eid <- labelEnemy label]
  QuestionLabel _ _ q -> fightTargetsOf q
  _ -> []
 where
  labelEnemy = \case
    FightLabel eid _ -> [eid]
    FightLabelWithSkill eid _ _ -> [eid]
    _ -> []

spec :: Spec
spec = do
  describe "previewRun (enemy first, then the attack)" do
    it "offers the enemy a Knife attack would ask about" . gameTest $ \self -> do
      knife <- self `putAssetIntoPlay` Assets.knife
      enemy <- testEnemy & prop @"fight" 3
      location <- testLocation
      enemy `spawnAt` location
      self `moveTo` location
      [stab, _] <- self `getActionsFrom` knife
      previewFight self stab [] `shouldReturn` ("ok", Just [toId enemy])

    it "narrows a Flamethrower to the engaged enemy with the highest fight" . gameTest $ \self -> do
      flamethrower <- self `putAssetIntoPlay` Assets.flamethrower5
      weak <- testEnemy & prop @"fight" 2
      strong <- testEnemy & prop @"fight" 4
      location <- testLocation
      weak `spawnAt` location
      strong `spawnAt` location
      self `moveTo` location
      [burn] <- self `getActionsFrom` flamethrower
      previewFight self burn [] `shouldReturn` ("ok", Just [toId strong])

    it "stops at Cookie's Custom .32 mode question, and finds the enemy past it" . gameTest $ \self -> do
      cookies <- self `putAssetIntoPlay` Assets.cookiesCustom32
      enemy <- testEnemy & prop @"fight" 3
      location <- testLocation
      enemy `spawnAt` location
      self `moveTo` location
      [shoot] <- self `getActionsFrom` cookies
      previewFight self shoot [] `shouldReturn` ("ok", Just [])
      previewFight self shoot [0] `shouldReturn` ("ok", Just [toId enemy])

    it "leaves the game it was handed untouched" . gameTest $ \self -> do
      knife <- self `putAssetIntoPlay` Assets.knife
      enemy <- testEnemy & prop @"fight" 3
      location <- testLocation
      enemy `spawnAt` location
      self `moveTo` location
      [stab, _] <- self `getActionsFrom` knife
      void $ previewFight self stab []
      before <- getGame
      void $ previewFight self stab []
      after <- getGame
      toJSON after `shouldBe` toJSON before
      enemy.damage `shouldReturn` 0

  describe "weakness treachery draw narration" do
    it "leaves a drawn weakness treachery to its revelation line, so the drawer reads it once" . gameTest $ \self -> do
      [ordinary] <- testPlayerCards 1
      weakness <- genPlayerCard Treacheries.coverUp
      entry <- narrate $ InvestigatorDrewPlayerCardFrom self.id ordinary Nothing Nothing
      case logEntryBody entry of
        [LogI18n key _] -> key `shouldBe` "log.drawsCard"
        _ -> expectationFailure "Expected a localized draw entry"
      case ( narrationFor (InvestigatorDrewPlayerCardFrom self.id weakness Nothing Nothing)
               :: Maybe (TestAppT (Maybe LogEntry))
           ) of
        Nothing -> pure ()
        Just _ -> expectationFailure "DrewTreachery already names the weakness"
