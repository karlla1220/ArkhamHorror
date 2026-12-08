module SpecHook where

import QuestionDump (labelThread)
import Test.Hspec
import Test.Hspec.Core.Spec (Item (..), Location (..), mapSpecItem_)
import Prelude

hook :: Spec -> Spec
hook = parallel . mapSpecItem_ \item ->
  -- label inside the action: hspec may run it on another thread than the example wrapper
  item {itemExample = \params around -> itemExample item params (\action -> around (labelThread (label item) . action))}
 where
  -- "Arkham/Asset/Cards/MachetteSpec.hs" line 12 -> "MachetteSpec-12"
  label item = case itemLocation item of
    Just loc -> takeWhile (/= '.') (reverse (takeWhile (/= '/') (reverse (locationFile loc)))) <> "-" <> show (locationLine loc)
    Nothing -> "spec"
