import { Context } from 'cordis'
import { EmailConfigManager, type EmailSettings } from './config'
import { EmailService, type AdapterDisconnectInfo } from './service'

export type OB11StreamTransportType = 'ws' | 'ws-reverse' | 'http-sse'

export interface OB11ConnectionStatus {
  index: number
  type: OB11StreamTransportType
  name?: string
  target: string
  activeClients: number
  reason?: string
}

export interface MilkyConnectionStatus {
  target: string
  wsClients: number
  sseClients: number
  activeClients: number
  reason?: string
}

interface OnebotStatusProvider {
  getConnectionStatuses?(): OB11ConnectionStatus[]
}

interface MilkyStatusProvider {
  getConnectionStatus?(): MilkyConnectionStatus
}

declare module 'cordis' {
  interface Context {
    onebot: OnebotStatusProvider
    milky: MilkyStatusProvider
  }
  interface Events {
    'onebot/connection-change'(status: OB11ConnectionStatus): void
    'milky/connection-change'(status: MilkyConnectionStatus): void
  }
}

const OB11_TRANSPORT_LABELS: Record<OB11StreamTransportType, string> = {
  'ws': 'WebSocket 正向',
  'ws-reverse': 'WebSocket 反向',
  'http-sse': 'HTTP SSE',
}

interface StreamState {
  hasConnected: boolean
  episodeHandled: boolean
  generation: number
  timer?: ReturnType<typeof setTimeout>
  sending?: { generation: number; task: Promise<void> }
  reason?: string
}

function readAccount(ctx: Context): { uin: string; nick?: string } | undefined {
  const protocol = ctx.get('qqProtocol') as { selfInfo?: { uin?: string; nick?: string } } | undefined
  const uin = protocol?.selfInfo?.uin
  if (!uin) return undefined
  return { uin, nick: protocol?.selfInfo?.nick || undefined }
}

export class StreamDisconnectMonitor {
  private readonly states = new Map<string, StreamState>()
  private disposed = false

  constructor(
    private readonly ctx: Context,
    private readonly emailService: EmailService,
    private readonly getDelaySeconds: () => number,
  ) {}

  private ensureState(key: string): StreamState {
    let state = this.states.get(key)
    if (!state) {
      state = { hasConnected: false, episodeHandled: false, generation: 0 }
      this.states.set(key, state)
    }
    return state
  }

  seed(key: string, activeClients: number) {
    if (this.disposed) return
    const state = this.ensureState(key)
    if (activeClients > 0) {
      state.hasConnected = true
      state.episodeHandled = false
    }
  }

  update(
    key: string,
    activeClients: number,
    reason: string | undefined,
    buildInfo: (finalReason?: string) => AdapterDisconnectInfo,
    isStillDisconnected?: () => boolean,
  ) {
    if (this.disposed) return
    const state = this.ensureState(key)

    if (activeClients > 0) {
      state.generation++
      state.hasConnected = true
      state.episodeHandled = false
      state.reason = undefined
      if (state.timer) {
        clearTimeout(state.timer)
        state.timer = undefined
      }
      return
    }

    if (reason) state.reason = reason
    if (!state.hasConnected) return
    if (state.episodeHandled || state.timer || state.sending?.generation === state.generation) return

    const delayMs = Math.max(0, this.getDelaySeconds()) * 1000
    const generation = state.generation
    state.timer = setTimeout(() => {
      state.timer = undefined
      if (this.disposed || generation !== state.generation || !state.hasConnected || state.episodeHandled) {
        return
      }
      if (isStillDisconnected && !isStillDisconnected()) {
        state.generation++
        state.episodeHandled = false
        state.reason = undefined
        return
      }
      const info = buildInfo(state.reason)
      this.ctx.logger.info(`[EmailNotification] ${info.protocol} (${info.target}) disconnected for ${delayMs}ms, sending notification`)
      const task = this.send(info, state, generation).finally(() => {
        if (state.sending?.task === task) state.sending = undefined
      })
      state.sending = { generation, task }
    }, delayMs)
  }

  private async send(info: AdapterDisconnectInfo, state: StreamState, generation: number) {
    try {
      const result = await this.emailService.sendAdapterDisconnectNotification(info)
      if (this.disposed || generation !== state.generation || !state.hasConnected) return
      state.episodeHandled = true
      if (result.success) {
        this.ctx.logger.info(`[EmailNotification] ${info.protocol} disconnect notification sent successfully`)
      } else {
        this.ctx.logger.error(`[EmailNotification] Failed to send ${info.protocol} disconnect notification:`, result.error)
      }
    } catch (error) {
      if (this.disposed || generation !== state.generation || !state.hasConnected) return
      state.episodeHandled = true
      this.ctx.logger.error(`[EmailNotification] ${info.protocol} disconnect notification error:`, error)
    }
  }

  dispose() {
    this.disposed = true
    for (const state of this.states.values()) {
      state.generation++
      if (state.timer) {
        clearTimeout(state.timer)
        state.timer = undefined
      }
    }
    this.states.clear()
  }
}

export function registerOnebotWatcher(ctx: Context, config: EmailSettings, emailService?: EmailService) {
  const service = emailService ?? new EmailService(new EmailConfigManager(() => ({ ...config, enabled: true })), ctx.logger)
  const monitor = new StreamDisconnectMonitor(ctx, service, () => config.disconnectDelay ?? 30)

  const initial = ctx.onebot.getConnectionStatuses?.() ?? []
  for (const status of initial) {
    monitor.seed(String(status.index), status.activeClients)
  }

  ctx.on('onebot/connection-change', (status) => {
    const key = String(status.index)
    monitor.update(
      key,
      status.activeClients,
      status.reason,
      (finalReason) => ({
        protocol: 'OneBot 11',
        transport: OB11_TRANSPORT_LABELS[status.type] ?? status.type,
        name: status.name,
        target: status.target,
        account: readAccount(ctx),
        reason: finalReason,
        timestamp: new Date(),
      }),
      () => {
        const live = ctx.get('onebot')?.getConnectionStatuses?.()?.find(item => item.index === status.index)
        return live ? live.activeClients === 0 : true
      },
    )
  })

  ctx.effect(() => () => monitor.dispose())
}

export function registerMilkyWatcher(ctx: Context, config: EmailSettings, emailService?: EmailService) {
  const service = emailService ?? new EmailService(new EmailConfigManager(() => ({ ...config, enabled: true })), ctx.logger)
  const monitor = new StreamDisconnectMonitor(ctx, service, () => config.disconnectDelay ?? 30)
  const key = 'event'

  const initial = ctx.milky.getConnectionStatus?.()
  if (initial) {
    monitor.seed(key, initial.activeClients)
  }

  ctx.on('milky/connection-change', (status) => {
    monitor.update(
      key,
      status.activeClients,
      status.reason,
      (finalReason) => ({
        protocol: 'Milky',
        transport: 'WebSocket / SSE 事件流',
        target: status.target,
        account: readAccount(ctx),
        reason: finalReason,
        timestamp: new Date(),
      }),
      () => {
        const live = ctx.get('milky')?.getConnectionStatus?.()
        return live ? live.activeClients === 0 : true
      },
    )
  })

  ctx.effect(() => () => monitor.dispose())
}
