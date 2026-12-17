import Application (appMain)
import Arkham.Game ()
import FrontendUx (withTool)
import Prelude (IO)

main :: IO ()
main = withTool appMain
