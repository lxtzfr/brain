import { cacheDir as daemonCacheDir } from '../src/my-stack/daemon/daemon.mjs'

// What the machine caches (update check, daemon logs, job states): the folder every local daemon uses
// (`$XDG_CACHE_HOME`, else `~/.cache`), unless $BRAIN_CACHE_DIR moves it. Apart from home.mjs: the prompt hook finds the
// brain on every prompt and must not load the daemon kit.
export const cacheDir = () => process.env.BRAIN_CACHE_DIR ?? daemonCacheDir('brain')
