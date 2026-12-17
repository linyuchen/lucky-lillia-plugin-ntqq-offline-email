import Schema from 'schemastery'
import type { Context } from 'cordis'
import { EmailConfigManager, checkEmail, type EmailSettings } from './config'
import { EmailService } from './service'

// A tool for the Harness plugin's AI (`ctx.tools`, optional): email the owner, at the address this plugin sends its
// alerts to, through the same SMTP settings. The owner may use it freely; anyone else needs the owner's approval,
// as it lands in the owner's inbox. The mail says which chat it came from and who asked.

// Minimal shape of harness's optional `ctx.tools` service, avoiding a hard package dependency
interface AgentSession {
  chat: string
  userId?: string
  byOwner?: boolean
}
interface ToolContext {
  session: AgentSession
}
interface ToolResult {
  content: string
  isError?: boolean
}
interface ToolDefinition<A = any> {
  name: string
  description: string
  parameters: Schema<any, A>
  readonly?: boolean
  timeout?: number
  needsApproval?(args: A, call: ToolContext): boolean
  preview?(args: A, call: ToolContext): string
  execute(args: A, call: ToolContext): Promise<ToolResult>
}
interface HarnessTools {
  register<A>(tool: ToolDefinition<A>): () => void
}

type Args = { subject: string; text: string }

const time = () => new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })

export function registerEmailTool(ctx: Context, getConfig: () => EmailSettings): void {
  ctx.inject(['tools'], scope => {
    const tools = scope.get('tools') as HarnessTools
    const logger = scope.logger('offline-email')
    const tool: ToolDefinition<Args> = {
      name: 'owner_email',
      description: '给主人发一封邮件（发到本插件设置的收件邮箱）：用于需要主人留意但不在线时的提醒、汇报。'
        + '主人自己让发不用确认；其他人让发要主人批准。',
      parameters: Schema.object({
        subject: Schema.string().required().min(1).max(120).description('邮件标题'),
        text: Schema.string().required().min(1).max(10_000).description('邮件正文'),
      }),
      timeout: 60_000,
      needsApproval: (_args, { session }) => session?.byOwner !== true,
      preview: ({ subject, text }) => `发邮件给主人：${subject}\n${text.slice(0, 500)}`,
      async execute({ subject, text }, { session }) {
        const config = getConfig()
        const issues = checkEmail(config, true)
        if (issues.length) return { content: `邮件没有配置好：${issues.map(issue => issue.message).join('，')}`, isError: true }
        const service = new EmailService(new EmailConfigManager(() => ({ ...config, enabled: true })), logger)
        const result = await service.sendNotice({
          subject: `[莉莉娅] ${subject}`,
          lead: subject,
          rows: [
            ['会话', session?.chat ?? '未知'],
            ...session?.userId ? [['发起人', session.byOwner ? `${session.userId}（主人）` : session.userId] as [string, string]] : [],
            ['时间', time()],
          ],
          note: text,
          footer: '幸运莉莉娅 · AI 发来的邮件',
        })
        if (!result.success) {
          logger.warn(`owner_email 失败：${result.error}`)
          return { content: `发送失败：${result.error}`, isError: true }
        }
        return { content: `已发到主人的邮箱：${subject}` }
      },
    }
    scope.effect(() => tools.register(tool))
  })
}
