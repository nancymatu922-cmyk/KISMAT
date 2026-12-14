import { useEffect, useState } from 'react'

export function useClock(timezone) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(timer)
  }, [])
  return {
    date: new Intl.DateTimeFormat('en-KE', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: timezone }).format(now),
    time: new Intl.DateTimeFormat('en-KE', { hour: '2-digit', minute: '2-digit', timeZone: timezone }).format(now),
    hour: Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: timezone }).format(now)),
  }
}
