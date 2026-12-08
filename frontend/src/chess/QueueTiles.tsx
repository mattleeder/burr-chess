import React, { useContext, useEffect, useRef, useState } from "react"
import { LoaderCircle } from "lucide-react"
import { NavigateFunction, useNavigate } from "react-router-dom"
import { API, apiFetch } from "../api"
import { AuthContext } from "../auth/AuthContext"
import "./QueueTiles.css"

interface QueueObject {
  timeFormatInMilliseconds: number,
  incrementInMilliseconds: number,
}

export interface QueueState {
    waiting: boolean,
    setWaiting: React.Dispatch<React.SetStateAction<boolean>>,
    inQueue: boolean,
    setInQueue: React.Dispatch<React.SetStateAction<boolean>>,
    queueName: string,
    setQueueName:  React.Dispatch<React.SetStateAction<string>>,
    error: string,
    setError: React.Dispatch<React.SetStateAction<string>>,
    eventSource: React.RefObject<EventSource | null>,
    matchFoundState: React.RefObject<MatchFoundState | null>,
    navigate: NavigateFunction,
    csrfToken: string,
}

interface MatchFoundState {
  matchRoom: string,
  timeFormatInMilliseconds: number,
  incrementInMilliseconds: number,
}

enum ClickAction {
  leaveQueue,
  joinQueue,
  changeQueue,
}
  
export const queueObjectsMap = new Map<string, QueueObject>()
  
function addQueueObject(timeFormatInMinutes: number, incrementInSeconds: number) {
  queueObjectsMap.set(`${timeFormatInMinutes} + ${incrementInSeconds}`, {
    timeFormatInMilliseconds: timeFormatInMinutes * 60 * 1000,
    incrementInMilliseconds: incrementInSeconds * 1000,
  })
}
  
addQueueObject(1, 0)
addQueueObject(2, 1)
addQueueObject(3, 0)
  
addQueueObject(3, 2)
addQueueObject(5, 0)
addQueueObject(5, 3)
  
addQueueObject(10, 0)
addQueueObject(10, 5)
addQueueObject(15, 10)

async function tryJoinQueue(queueName: string, matchFoundState: React.RefObject<MatchFoundState | null>, eventSource: React.RefObject<EventSource | null>, navigate: NavigateFunction, csrfToken: string, onError: (msg: string) => void) {
  const queueObject = queueObjectsMap.get(queueName)
  if (queueObject === undefined) {
    throw new Error("Queue object not found")
  }

  const response = await apiFetch(API.joinQueue, csrfToken, {
    signal: AbortSignal.timeout(5000),
    method: "POST",
    credentials: 'include',
    body: JSON.stringify({
      "timeFormatInMilliseconds": queueObject.timeFormatInMilliseconds,
      "incrementInMilliseconds": queueObject.incrementInMilliseconds,
      "action": "join",
    })
  })

  if (!response.ok) {
    throw new Error(response.statusText)
  }

  // Joined, start listening for events.
  // Capture `es` so onerror/onmessage can tell whether they belong to the
  // current EventSource or a stale one that was replaced by a later join.
  const es = new EventSource(API.listenForMatch, {
    withCredentials: true,
  })
  eventSource.current = es

  es.onmessage = (event) => {
    // Allow navigation if this is the active EventSource OR if onerror cleared it
    // (eventSource.current === null) but the match notification arrived at the same
    // time as the connection error — both events can be queued simultaneously.
    if (eventSource.current !== null && eventSource.current !== es) return
    const splitData = event.data.split(",")
    if (splitData.length < 3) {
      console.error("SSE: malformed match data", event.data)
      return
    }
    const matchRoom = splitData[0]
    const timeFormatInMilliseconds = splitData[1]
    const incrementInMilliseconds = splitData[2]
    matchFoundState.current = {
      matchRoom,
      timeFormatInMilliseconds,
      incrementInMilliseconds,
    }
    navigate("matchroom/" + matchFoundState.current.matchRoom, { state: matchFoundState.current })
  }

  es.onerror = (event) => {
    if (eventSource.current !== es) {
      // Stale EventSource (server closed its channel when a newer one connected).
      // Close it to prevent auto-reconnect and ignore the error.
      es.close()
      return
    }
    console.error(`SSE Error: ${event}`)
    console.error(event)
    es.close()
    eventSource.current = null
    tryLeaveQueue(queueName, eventSource, csrfToken).catch(console.error)
    onError("Connection to server lost. Please try again.")
  }
}

export async function tryLeaveQueue(queueName: string, eventSource: React.RefObject<EventSource | null>, csrfToken: string) {
  const queueObject = queueObjectsMap.get(queueName)
  if (queueObject === undefined) {
    throw new Error("Queue object not found")
  }
  const response = await apiFetch(API.joinQueue, csrfToken, {
    method: "POST",
    credentials: 'include',
    body: JSON.stringify({
      "timeFormatInMilliseconds": queueObject.timeFormatInMilliseconds,
      "incrementInMilliseconds": queueObject.incrementInMilliseconds,
      "action": "leave",
    })
  })

  if (!response.ok) {
    throw new Error(response.statusText)
  }

  // Left
  eventSource.current?.close()
}

export async function toggleQueue({
  waiting,
  setWaiting,
  inQueue,
  setInQueue,
  queueName,
  setQueueName,
  setError,
  eventSource,
  matchFoundState,
  navigate,
  csrfToken
}: QueueState, newQueueName: string) {
  if (waiting) {
    return
  }

  setWaiting(true)
  setError("")
  let clickAction
  if (!inQueue) {
    clickAction = ClickAction.joinQueue
  } else if (queueName == newQueueName) {
    clickAction = ClickAction.leaveQueue
  } else {
    clickAction = ClickAction.changeQueue
  }

  const onError = (msg: string) => { setInQueue(false); setQueueName(""); setError(msg) }

  try {
    switch(clickAction) {
    case ClickAction.leaveQueue:
      await tryLeaveQueue(queueName, eventSource, csrfToken)
      setInQueue(false)
      setQueueName("")
      break

    case ClickAction.changeQueue:
      await tryLeaveQueue(queueName, eventSource, csrfToken)
      await tryJoinQueue(newQueueName, matchFoundState, eventSource, navigate, csrfToken, onError)
      setQueueName(newQueueName)
      break

    case ClickAction.joinQueue:
      await tryJoinQueue(newQueueName, matchFoundState, eventSource, navigate, csrfToken, onError)
      setInQueue(true)
      setQueueName(newQueueName)
    }
  } catch (e) {
    console.error(e)
  } finally {
    setWaiting(false)
  }
  
}

function QueueButton({ queueState, nameOfQueue, queueType }: { queueState: QueueState, nameOfQueue: string, queueType: string }) {
  const loading = nameOfQueue == queueState.queueName
  return (
    <>
      {loading ?
        <button onClick={() => toggleQueue(queueState, nameOfQueue)} className="queueButton"><LoaderCircle className="loaderSpin"/></button>
        :
        <button onClick={() => toggleQueue(queueState, nameOfQueue)} className="queueButton"><span>{nameOfQueue}<br />{queueType}</span></button>
      }
    </>
  )
}

  
export function QueueTiles() {
  const [waiting, setWaiting] = useState(false)
  const [inQueue, setInQueue] = useState(false)
  const [queueName, setQueueName] = useState("")
  const [error, setError] = useState("")
  // Refs mirror state so the unmount cleanup can read current values
  // instead of the stale closure captured at mount time.
  const queueNameRef = useRef(queueName)
  const eventSource = useRef<EventSource>(null)
  const matchFoundState = useRef<MatchFoundState>(null)
  const navigate = useNavigate()
  const { csrfToken, isLoggedIn } = useContext(AuthContext)
  const csrfTokenRef = useRef(csrfToken)
  const wasLoggedInRef = useRef(isLoggedIn)

  const queueState: QueueState = {
    waiting,
    setWaiting,
    inQueue,
    setInQueue,
    queueName,
    setQueueName,
    error,
    setError,
    eventSource,
    matchFoundState,
    navigate,
    csrfToken,
  }

  useEffect(() => {
    queueNameRef.current = queueName
  }, [queueName])

  useEffect(() => {
    csrfTokenRef.current = csrfToken
  }, [csrfToken])

  // The server drops the player from the queue on logout, so stop searching here too.
  useEffect(() => {
    if (wasLoggedInRef.current && !isLoggedIn) {
      eventSource.current?.close()
      eventSource.current = null
      setInQueue(false)
      setQueueName("")
    }
    wasLoggedInRef.current = isLoggedIn
  }, [isLoggedIn])

  useEffect(() => {
    const leaveOnUnmount = async () => {
      if (!queueNameRef.current) return
      try {
        await tryLeaveQueue(queueNameRef.current, eventSource, csrfTokenRef.current)
      } catch (e) {
        console.error(e)
      }
    }
    return () => {
      leaveOnUnmount()
    }
  }, [])
  
  return (
    <>
      <div><span className="queueTilesTitle">Select Time Format</span></div>
      {error && <div style={{ color: "var(--color-error)", textAlign: "center", marginBottom: "8px" }}>{error}</div>}
      <div className="queueTilesContainer">
        <QueueButton queueState={queueState} nameOfQueue="1 + 0" queueType="Bullet"/>
        <QueueButton queueState={queueState} nameOfQueue="2 + 1" queueType="Bullet"/>
        <QueueButton queueState={queueState} nameOfQueue="3 + 0" queueType="Blitz"/>

        <QueueButton queueState={queueState} nameOfQueue="3 + 2" queueType="Blitz"/>
        <QueueButton queueState={queueState} nameOfQueue="5 + 0" queueType="Blitz"/>
        <QueueButton queueState={queueState} nameOfQueue="5 + 3" queueType="Blitz"/>

        <QueueButton queueState={queueState} nameOfQueue="10 + 0" queueType="Rapid"/>
        <QueueButton queueState={queueState} nameOfQueue="10 + 5" queueType="Rapid"/>
        <QueueButton queueState={queueState} nameOfQueue="15 + 10" queueType="Rapid"/>
      </div>
    </>
  )
}