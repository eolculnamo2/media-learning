import assert from 'node:assert/strict'

export async function connectAudioBrowser() {
  const cdp = process.env.CDP_URL ?? 'http://127.0.0.1:9230'
  const tabs = await (await fetch(`${cdp}/json`)).json()
  const socket = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  let id = 0
  const pending = new Map()
  const runtimeErrors = []
  const networkRequests = []
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data)
    if (message.method === 'Runtime.exceptionThrown') runtimeErrors.push(message.params.exceptionDetails)
    if (message.method === 'Network.requestWillBeSent') networkRequests.push(message.params.request)
    const request = pending.get(message.id)
    if (!request) return
    pending.delete(message.id)
    if (message.error) request.reject(message.error)
    else request.resolve(message.result)
  })

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params }))
    })
  }

  async function evaluate(expression) {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    assert.ok(!response.exceptionDetails, JSON.stringify(response.exceptionDetails))
    return response.result.value
  }

  async function check(expression, label) {
    for (let attempt = 0; attempt < 80; attempt++) {
      if (await evaluate(expression)) {
        console.log(`PASS: ${label}`)
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    assert.fail(label)
  }

  async function press(key, code, windowsVirtualKeyCode) {
    const event = { key, code, windowsVirtualKeyCode }
    await send('Input.dispatchKeyEvent', { ...event, type: 'rawKeyDown' })
    if (key === 'Enter') await send('Input.dispatchKeyEvent', { ...event, type: 'char', text: '\r' })
    await send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' })
  }

  async function enter(selector) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`)
    await press('Enter', 'Enter', 13)
  }

  return { send, evaluate, check, press, enter, runtimeErrors, networkRequests, close: () => socket.close() }
}
