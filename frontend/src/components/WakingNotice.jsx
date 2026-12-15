import { useSyncExternalStore } from 'react'
import { subscribeWaking, isWaking } from '../api/client'

export default function WakingNotice() {
  const waking = useSyncExternalStore(subscribeWaking, isWaking)
  // the status region stays in the page so screen readers hear the message arrive
  return (
    <div role="status">
      {waking && <p className="waking">Waking up the server, this can take about a minute.</p>}
    </div>
  )
}
