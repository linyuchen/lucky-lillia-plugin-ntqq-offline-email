import React, { useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import {
  SchemaSettings, usePluginContext, usePlugins, usePluginStatus, type PluginConfigState, type WebUIPlugin,
} from '@luckylillia-dev/plugin-sdk/webui'
import { GuideDialog } from './GuideDialog'

export const name = '@luckylillia-dev/plugin-ntqq-offline-email'

const PROTOCOL_PLUGINS = [
  { field: 'ntqqOffline', pkg: '@luckylillia-dev/plugin-nt-protocol', label: 'NTQQ 协议' },
  { field: 'onebotDisconnect', pkg: '@luckylillia-dev/plugin-onebot11', label: 'OneBot 11' },
  { field: 'milkyDisconnect', pkg: '@luckylillia-dev/plugin-milky', label: 'Milky' },
] as const

// The bot fills in the stored password when the form still holds the mask (testRoutes.ts)
const TestButton: React.FC<{ config: PluginConfigState }> = ({ config }) => {
  const ctx = usePluginContext()
  const plugin = usePluginStatus()
  const plugins = usePlugins()
  const available = !!plugin && !plugin.disabled && plugin.state === 'active'
  const [sending, setSending] = useState(false)
  const send = async () => {
    setSending(true)
    try {
      await ctx.api('/api/ntqq-offline-email/test', { method: 'POST', body: { config: config.value } })
      ctx.toast('测试邮件发送成功')
    } catch (e) {
      ctx.toast(e instanceof Error ? e.message : '测试邮件发送失败', 'error')
    } finally {
      setSending(false)
    }
  }

  const inactiveSelected = plugins && config.value
    ? PROTOCOL_PLUGINS.filter(({ field, pkg }) => {
      if (!config.value?.[field]) return false
      const target = plugins.find(entry => entry.name === pkg)
      return !target || target.disabled
    }).map(item => item.label)
    : []

  return (
    <div className="space-y-2.5 min-w-0">
      {inactiveSelected.length > 0 && (
        <p className="text-xs text-amber-600 dark:text-amber-400 break-words">
          当前已勾选 {inactiveSelected.join('、')} 通知，但对应插件尚未安装或启用；启用后将自动开始监控。
        </p>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 min-w-0">
        <button type="button" onClick={send} disabled={sending || !config.value || !available} className="btn-glass flex items-center gap-2 flex-shrink-0 whitespace-nowrap self-start sm:self-auto">
          {sending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
          发送测试邮件
        </button>
        {!available && (
          <span className="text-xs text-theme-muted min-w-0 break-words [overflow-wrap:anywhere]">启用本插件后可发送测试邮件，无需登录 QQ</span>
        )}
      </div>
    </div>
  )
}

const GUIDE_URL = 'https://luckylillia.com/guide/config_email'

const EmailSettings = () => {
  const [guideOpen, setGuideOpen] = useState(false)
  // The WebUI draws the link next to the title; catching its click here shows the guide in a dialog instead of
  // opening the page. display: contents keeps the wrapper out of the layout.
  const openGuide = (event: React.MouseEvent) => {
    const link = (event.target as Element).closest('a')
    if (link?.getAttribute('href') !== GUIDE_URL) return
    event.preventDefault()
    setGuideOpen(true)
  }
  return (
    <div className="contents" onClickCapture={openGuide}>
      <SchemaSettings
        links={[{ label: '设置向导', href: GUIDE_URL }]}
        sections={[{
          title: '通知范围',
          description: '选择需要发送邮件提醒的掉线或断连事件',
          fields: ['ntqqOffline', 'onebotDisconnect', 'milkyDisconnect', 'disconnectDelay'],
        }]}
      >
        {(config: PluginConfigState) => <TestButton config={config} />}
      </SchemaSettings>
      {guideOpen && <GuideDialog onClose={() => setGuideOpen(false)} />}
    </div>
  )
}

const apply: WebUIPlugin = (ctx) => {
  // Works before login and with notifications off, so they can be set up first and switched on after
  ctx.page({ id: 'email', title: '邮件通知', icon: 'mail', component: EmailSettings, order: 13, settings: true })
}

export default apply
