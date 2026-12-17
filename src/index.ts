import type {} from '@luckylillia-dev/plugin-sdk'
import type {} from '@luckylillia-dev/plugin-nt-protocol/contracts'
import { Context } from 'cordis'
import { EmailSchema, type EmailSettings } from './config'
import { EmailNotificationService } from './notifications'
import { registerMilkyWatcher, registerOnebotWatcher } from './adapterWatchers'
import { createEmailRoutes, EMAIL_API } from './testRoutes'
import { registerEmailTool } from './tools'

export const name = '@luckylillia-dev/plugin-ntqq-offline-email'
export const Config = EmailSchema
export type Config = EmailSettings

// Keep the settings test available while the enabled plugin waits for protocols/adapters or an account login.
// These branches belong to this entry, so disabling/unloading it removes routes and watchers cleanly.
export function apply(ctx: Context, config: EmailSettings) {
  ctx.inject(['webuiServer'], ctx => { ctx.webuiServer.route(EMAIL_API, createEmailRoutes(ctx, () => config)) })
  // AI tool for the Harness plugin, when it is installed: email the owner
  registerEmailTool(ctx, () => config)
  if (config.ntqqOffline !== false) {
    ctx.inject(['qqProtocol'], ctx => { ctx.plugin(EmailNotificationService, config) })
  }
  if (config.onebotDisconnect) {
    ctx.inject(['onebot'], ctx => { registerOnebotWatcher(ctx, config) })
  }
  if (config.milkyDisconnect) {
    ctx.inject(['milky'], ctx => { registerMilkyWatcher(ctx, config) })
  }
}
