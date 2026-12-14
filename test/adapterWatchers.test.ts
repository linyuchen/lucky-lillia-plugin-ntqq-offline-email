import { Context, Service } from 'cordis'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as EmailPlugin from '../src/index'
import type { MilkyConnectionStatus, OB11ConnectionStatus } from '../src/adapterWatchers'
import type { EmailSettings } from '../src/config'

const smtp = vi.hoisted(() => ({
  mails: [] as { subject: string; text?: string; html: string }[],
  send: vi.fn(async (mail: { subject: string; text?: string; html: string }) => {
    smtp.mails.push(mail)
    return { messageId: `msg-${smtp.mails.length}` }
  }),
}))

vi.mock('nodemailer', () => ({
  default: { createTransport: () => ({ sendMail: smtp.send }) },
}))

const baseSettings: EmailSettings = {
  smtp: { host: 'smtp.example.com', port: 587, secure: false, auth: { user: 'bot@example.com', pass: 'secret' } },
  from: 'bot@example.com',
  to: 'owner@example.com',
  ntqqOffline: false,
  onebotDisconnect: true,
  milkyDisconnect: true,
  disconnectDelay: 10,
}

class MockOnebot extends Service {
  statuses: OB11ConnectionStatus[]
  constructor(ctx: Context, initial: OB11ConnectionStatus[] = []) {
    super(ctx, 'onebot')
    this.statuses = initial
  }
  getConnectionStatuses() {
    return this.statuses
  }
  update(status: OB11ConnectionStatus) {
    const idx = this.statuses.findIndex(item => item.index === status.index)
    if (idx >= 0) this.statuses[idx] = status
    else this.statuses.push(status)
    this.ctx.emit('onebot/connection-change', status)
  }
}

class MockMilky extends Service {
  status: MilkyConnectionStatus
  constructor(ctx: Context, initial?: MilkyConnectionStatus) {
    super(ctx, 'milky')
    this.status = initial ?? { target: '127.0.0.1:3010/event', wsClients: 0, sseClients: 0, activeClients: 0 }
  }
  getConnectionStatus() {
    return this.status
  }
  update(status: MilkyConnectionStatus) {
    this.status = status
    this.ctx.emit('milky/connection-change', status)
  }
}

describe('OneBot 11 & Milky disconnect email watchers', () => {
  let ctx: Context

  beforeEach(() => {
    vi.useFakeTimers()
    smtp.mails = []
    smtp.send.mockClear()
    ctx = new Context()
  })

  afterEach(async () => {
    await ctx.fiber.dispose()
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('ignores never-connected adapters, coalesces 3s ws-reverse retries into one mail, and rearms after reconnect', async () => {
    await ctx.plugin(MockOnebot, [
      { index: 0, type: 'ws-reverse', name: 'AstrBot', target: 'ws://127.0.0.1:6199/ws', activeClients: 0 },
    ])
    await ctx.plugin(EmailPlugin, baseSettings)
    const onebot = ctx.get('onebot') as MockOnebot

    // Failing before the first open must not notify
    onebot.update({ index: 0, type: 'ws-reverse', name: 'AstrBot', target: 'ws://127.0.0.1:6199/ws', activeClients: 0, reason: 'ECONNREFUSED (code 1006)' })
    await vi.advanceTimersByTimeAsync(15_000)
    expect(smtp.mails).toHaveLength(0)

    // First connection succeeds, then drops and retries every 3s
    onebot.update({ index: 0, type: 'ws-reverse', name: 'AstrBot', target: 'ws://127.0.0.1:6199/ws', activeClients: 1 })
    onebot.update({ index: 0, type: 'ws-reverse', name: 'AstrBot', target: 'ws://127.0.0.1:6199/ws', activeClients: 0, reason: '连接关闭 (code 1006)' })
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(3_000)
      onebot.update({ index: 0, type: 'ws-reverse', name: 'AstrBot', target: 'ws://127.0.0.1:6199/ws', activeClients: 0, reason: 'ECONNREFUSED (code 1006)' })
    }
    expect(smtp.mails).toHaveLength(0)

    // Crosses the 10s grace period -> sends exactly 1 email
    await vi.advanceTimersByTimeAsync(1_500)
    expect(smtp.mails).toHaveLength(1)
    expect(smtp.mails[0].subject).toBe('幸运莉莉娅 · OneBot 11 断连通知')
    expect(smtp.mails[0].text).toContain('AstrBot')
    expect(smtp.mails[0].text).toContain('ECONNREFUSED (code 1006)')

    // Further failed retries do not spam more emails
    onebot.update({ index: 0, type: 'ws-reverse', name: 'AstrBot', target: 'ws://127.0.0.1:6199/ws', activeClients: 0, reason: 'ECONNREFUSED (code 1006)' })
    await vi.advanceTimersByTimeAsync(20_000)
    expect(smtp.mails).toHaveLength(1)

    // Reconnect and drop again -> sends a second email
    onebot.update({ index: 0, type: 'ws-reverse', name: 'AstrBot', target: 'ws://127.0.0.1:6199/ws', activeClients: 1 })
    onebot.update({ index: 0, type: 'ws-reverse', name: 'AstrBot', target: 'ws://127.0.0.1:6199/ws', activeClients: 0, reason: '连接关闭 (code 1001)' })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(smtp.mails).toHaveLength(2)
  })

  it('cancels pending notification when downstream reconnects within the grace delay', async () => {
    await ctx.plugin(MockOnebot, [
      { index: 0, type: 'ws', target: '127.0.0.1:3001', activeClients: 1 },
    ])
    await ctx.plugin(EmailPlugin, baseSettings)
    const onebot = ctx.get('onebot') as MockOnebot

    // Seeded activeClients: 1 -> drops to 0 -> reconnects after 5s (< 10s delay)
    onebot.update({ index: 0, type: 'ws', target: '127.0.0.1:3001', activeClients: 0, reason: '连接关闭 (code 1000)' })
    await vi.advanceTimersByTimeAsync(5_000)
    onebot.update({ index: 0, type: 'ws', target: '127.0.0.1:3001', activeClients: 1 })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(smtp.mails).toHaveLength(0)
  })

  it('notifies for Milky only when all WS and SSE clients disconnect and cancels on adapter dispose', async () => {
    const milkyFiber = await ctx.plugin(MockMilky, {
      target: '127.0.0.1:3010/event',
      wsClients: 1,
      sseClients: 1,
      activeClients: 2,
    })
    ctx.provide('qqProtocol', { selfInfo: { uin: '998877', nick: 'Lillia' } })
    await ctx.plugin(EmailPlugin, baseSettings)
    const milky = ctx.get('milky') as MockMilky

    // One client disconnects, one SSE client remains -> must not notify
    milky.update({ target: '127.0.0.1:3010/event', wsClients: 0, sseClients: 1, activeClients: 1, reason: 'WebSocket 连接关闭 (code 1000)' })
    await vi.advanceTimersByTimeAsync(15_000)
    expect(smtp.mails).toHaveLength(0)

    // Last SSE client disconnects -> notifies after 10s
    milky.update({ target: '127.0.0.1:3010/event', wsClients: 0, sseClients: 0, activeClients: 0, reason: 'SSE 连接已断开' })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(smtp.mails).toHaveLength(1)
    expect(smtp.mails[0].subject).toBe('幸运莉莉娅 · Milky 断连通知')
    expect(smtp.mails[0].text).toContain('Lillia（998877）')
    expect(smtp.mails[0].text).toContain('SSE 连接已断开')

    // Reconnect, drop, then dispose Milky before delay expires -> no email sent
    milky.update({ target: '127.0.0.1:3010/event', wsClients: 1, sseClients: 0, activeClients: 1 })
    milky.update({ target: '127.0.0.1:3010/event', wsClients: 0, sseClients: 0, activeClients: 0, reason: 'WebSocket 连接关闭 (code 1006)' })
    await vi.advanceTimersByTimeAsync(4_000)
    await milkyFiber.dispose()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(smtp.mails).toHaveLength(1)
  })
})
