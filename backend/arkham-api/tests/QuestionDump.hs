{- | ARKHAM_QUESTION_DUMP=<dir>: every question shape a spec reaches for the
first time is written to <dir> as the PublicGame the client receives, named
after the spec that reached it, for frontend/harness/corpus/triage.mjs.

  ARKHAM_QUESTION_DUMP=/tmp/corpus/specs stack test

The shape is the question's wrapper tags plus each choice's UI tag with its
ability type or target tag, and whether a skill test is running -- the same
things the frontend routes on, so a new shape is worth a look.
-}
module QuestionDump (dumpQuestion, labelThread) where

import Arkham.Game (Game (..), PublicGame (..))
import Control.Concurrent (ThreadId, myThreadId)
import Control.Monad (when)
import Data.Aeson (Value (..), encodeFile, toJSON)
import Data.Aeson.KeyMap qualified as KeyMap
import Data.Foldable (toList)
import Data.IORef
import Data.List (intercalate)
import Data.Map.Strict qualified as Map
import Data.Maybe (isJust)
import Data.Set qualified as Set
import Data.Text qualified as T
import System.Environment (lookupEnv)
import System.IO.Unsafe (unsafePerformIO)
import Prelude

data Dump = Dump FilePath (IORef (Set.Set String)) (IORef (Map.Map ThreadId String))

dump :: Maybe Dump
dump = unsafePerformIO $ lookupEnv "ARKHAM_QUESTION_DUMP" >>= traverse \dir -> Dump dir <$> newIORef mempty <*> newIORef mempty
{-# NOINLINE dump #-}

-- | Run a spec with its name attached to this thread, for the dump's file names.
labelThread :: String -> IO a -> IO a
labelThread label act = case dump of
  Nothing -> act
  Just (Dump _ _ labels) -> do
    tid <- myThreadId
    -- shortcut: labels are never removed; fine for one suite run, a leak for a long-lived process
    atomicModifyIORef' labels \m -> (Map.insert tid label m, ())
    act

dumpQuestion :: Game -> IO ()
dumpQuestion g = case dump of
  Just (Dump dir seen labels) | not (null (gameQuestion g)) -> do
    let key = intercalate " " (show (isJust (gameSkillTest g)) : Set.toList (foldMap shape (toList (gameQuestion g))))
    -- the file number comes from the same atomic update, so parallel specs never share a file
    (new, n) <- atomicModifyIORef' seen \s -> let s' = Set.insert key s in (s', (Set.notMember key s, Set.size s'))
    when new do
      label <- Map.findWithDefault "unknown" <$> myThreadId <*> readIORef labels
      encodeFile (dir <> "/" <> show n <> "-" <> label <> ".json") (PublicGame ("spec" :: T.Text) "spec" [] g)
  _ -> pure ()
 where
  shape q = Set.fromList (wrappers (toJSON q))
  wrappers = \case
    Object o -> tagOf o : maybe [] wrappers (KeyMap.lookup "question" o) <> concatMap choice (choicesOf o)
    _ -> []
  choicesOf o = [c | k <- ["choices", "groups"], Just (Array a) <- [KeyMap.lookup k o], x <- toList a, c <- cells x]
  cells = \case
    Array a -> toList a
    x -> [x]
  choice = \case
    Object c -> ["  " <> tagOf c <> detail c]
    _ -> []
  detail c = case (KeyMap.lookup "ability" c, KeyMap.lookup "target" c) of
    (Just (Object a), _) | Just (Object t) <- KeyMap.lookup "type" a -> ":" <> tagOf t
    (_, Just (Object t)) -> ":" <> tagOf t
    _ -> ""
  tagOf o = case KeyMap.lookup "tag" o of
    Just (String t) -> T.unpack t
    _ -> "?"
