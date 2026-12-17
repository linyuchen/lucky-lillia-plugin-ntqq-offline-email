import nodemailer from 'nodemailer'
import type { Transporter } from 'nodemailer'
import { EmailConfigManager } from './config'

export interface EmailOptions {
  subject: string
  html: string
  text?: string
}

export interface SendResult {
  success: boolean
  messageId?: string
  error?: string
}

export interface BotInfo {
  uin: string
  uid: string
  nick: string
  timestamp: Date
}

export interface EmailNotice {
  subject: string
  lead: string
  rows: [string, string][]
  note?: string
  footer?: string
}

export interface AdapterDisconnectInfo {
  protocol: 'OneBot 11' | 'Milky'
  transport: string
  name?: string
  target: string
  account?: { uin: string; nick?: string }
  reason?: string
  timestamp: Date
}

export class EmailService {
  private configManager: EmailConfigManager
  private logger?: { info: (msg: string, ...args: unknown[]) => void; error: (msg: string, ...args: unknown[]) => void }

  constructor(configManager: EmailConfigManager, logger?: { info: (msg: string, ...args: unknown[]) => void; error: (msg: string, ...args: unknown[]) => void }) {
    this.configManager = configManager
    this.logger = logger
  }

  async sendEmail(options: EmailOptions): Promise<SendResult> {
    try {
      const config = this.configManager.getConfig()

      if (!config.enabled) {
        return {
          success: false,
          error: 'NTQQ掉线邮件通知未启用',
        }
      }

      const validation = this.configManager.validateConfig(config)
      if (!validation.valid) {
        return {
          success: false,
          error: `配置无效：${validation.errors.join(', ')}`,
        }
      }

      const transporter = this.createTransporter()

      const info = await transporter.sendMail({
        from: config.from,
        to: config.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
      })

      this.logger?.info('[EmailService] Email sent successfully:', info.messageId)

      return {
        success: true,
        messageId: info.messageId,
      }
    } catch (error) {
      const errorMessage = this.getErrorMessage(error)
      this.logger?.error('[EmailService] Failed to send email:', errorMessage)

      return {
        success: false,
        error: errorMessage,
      }
    }
  }

  async sendTestEmail(): Promise<SendResult> {
    const timestamp = formatTime(new Date())
    const options = formatTestEmail(timestamp)
    return this.sendEmail(options)
  }

  async sendOfflineNotification(botInfo: BotInfo, reason?: string): Promise<SendResult> {
    const options = formatOfflineEmail(botInfo, reason)
    return this.sendEmail(options)
  }

  async sendAdapterDisconnectNotification(info: AdapterDisconnectInfo): Promise<SendResult> {
    const options = formatAdapterDisconnectEmail(info)
    return this.sendEmail(options)
  }

  async sendNotice(notice: EmailNotice): Promise<SendResult> {
    return this.sendEmail({
      subject: notice.subject,
      ...renderEmail(notice.lead, notice.rows, notice.note, notice.footer ?? '幸运莉莉娅 · 邮件通知'),
    })
  }

  private createTransporter(): Transporter {
    const config = this.configManager.getConfig()

    return nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: {
        user: config.smtp.auth.user,
        pass: config.smtp.auth.pass,
      },
    })
  }

  private getErrorMessage(error: any): string {
    const config = this.configManager.getConfig()

    if (error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT') {
      return `无法连接到 SMTP 服务器：${config.smtp.host}:${config.smtp.port}`
    }

    if (error.code === 'EAUTH' || error.responseCode === 535) {
      return 'SMTP 认证失败，请检查用户名和密码'
    }

    if (error.code === 'ETIMEDOUT') {
      return '邮件发送超时，请检查网络连接'
    }

    if (error.responseCode === 550 || error.responseCode === 553) {
      return `收件人邮箱地址无效：${config.to}`
    }

    if (error.responseCode === 421 || error.responseCode === 450) {
      return '邮件发送频率超限，请稍后再试'
    }

    return error.message || '发生未知错误'
  }
}

function formatTime(date: Date): string {
  return date.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`)
}

// WebUI default theme (LuckyLillia.Bot webui/FE/styles/tokens.css), as solid colours for mail clients
const THEME = {
  font: "-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','HarmonyOS Sans SC','Microsoft YaHei UI','Microsoft YaHei',sans-serif",
  accentFrom: '#ec4899',
  accentTo: '#f87171',
  accentStrong: '#db2777',
  page: '#f1ebf8', // the light wallpaper wash
  text: '#1f1f1f', // --text-primary
  muted: '#8c8c8c', // --text-muted
  hint: '#b3b3b3', // --text-hint
  hairline: '#ededed',
}

// A white card on the WebUI wash with the accent gradient across its top; inline styles only.
function renderEmail(
  lead: string,
  rows: [string, string][],
  note?: string,
  footer = '幸运莉莉娅 · NTQQ掉线邮件通知',
): Pick<EmailOptions, 'html' | 'text'> {
  const t = THEME
  const cell = 'padding:3px 0;vertical-align:top'
  const table = rows.map(([label, value]) =>
    `<tr><td style="${cell};padding-right:20px;color:${t.muted};white-space:nowrap">${escapeHtml(label)}</td><td style="${cell}">${escapeHtml(value)}</td></tr>`,
  ).join('')
  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${t.page}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${t.page}" style="background:${t.page}">
<tr><td align="center" style="padding:32px 16px">
<div style="max-width:520px;margin:0 auto;text-align:left;background:#ffffff;border-radius:18px;overflow:hidden;font-family:${t.font};font-size:14px;line-height:1.7;color:${t.text}">
<div style="height:4px;line-height:4px;font-size:0;background-color:${t.accentFrom};background-image:linear-gradient(105deg,${t.accentFrom} 0%,${t.accentTo} 100%)">&nbsp;</div>
<div style="padding:24px 28px 8px">
<p style="margin:0 0 14px;font-size:16px;font-weight:600;color:${t.accentStrong}">${escapeHtml(lead)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;margin:0 0 ${note ? 14 : 20}px">${table}</table>
${note ? `<p style="margin:0 0 20px;white-space:pre-wrap">${escapeHtml(note)}</p>\n` : ''}</div>
<div style="padding:12px 28px 18px;border-top:1px solid ${t.hairline};color:${t.hint};font-size:12px">${escapeHtml(footer)}</div>
</div>
</td></tr>
</table>
</body>
</html>`
  const width = Math.max(...rows.map(([label]) => label.length))
  const text = [
    lead,
    '',
    ...rows.map(([label, value]) => `${label.padEnd(width, '　')}  ${value}`),
    ...note ? ['', note] : [],
    '',
    '-- ',
    footer,
  ].join('\n')
  return { html, text }
}

export function formatOfflineEmail(botInfo: BotInfo, reason?: string): EmailOptions {
  const account = botInfo.nick ? `${botInfo.nick}（${botInfo.uin}）` : botInfo.uin
  return {
    subject: '幸运莉莉娅掉线通知',
    ...renderEmail(
      `QQ 号 ${account}${botInfo.nick ? '' : ' '}掉线了。`,
      [
        ['时间', formatTime(botInfo.timestamp)],
        ['原因', reason?.trim() || 'QQ 没有给出原因'],
      ],
    ),
  }
}

export function formatAdapterDisconnectEmail(info: AdapterDisconnectInfo): EmailOptions {
  const lead = info.name
    ? `${info.protocol} 连接「${info.name}」（${info.transport}）已断开。`
    : `${info.protocol} ${info.transport}连接已断开。`
  const rows: [string, string][] = []
  if (info.account?.uin) {
    const account = info.account.nick ? `${info.account.nick}（${info.account.uin}）` : info.account.uin
    rows.push(['账号', account])
  }
  rows.push(
    ['协议', info.name ? `${info.protocol} · ${info.transport}（${info.name}）` : `${info.protocol} · ${info.transport}`],
    ['地址', info.target],
    ['时间', formatTime(info.timestamp)],
    ['原因', info.reason?.trim() || '连接断开且超时未恢复'],
  )
  return {
    subject: `幸运莉莉娅 · ${info.protocol} 断连通知`,
    ...renderEmail(lead, rows, undefined, '幸运莉莉娅 · 邮件通知'),
  }
}

export function formatTestEmail(timestamp: string): EmailOptions {
  return {
    subject: '幸运莉莉娅掉线通知：测试邮件',
    ...renderEmail(
      '能收到这封邮件，说明 SMTP 设置没问题。',
      [['发送时间', timestamp]],
      '以后 QQ 掉线，通知会发到这个邮箱。',
    ),
  }
}
