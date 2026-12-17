import { Context, Service } from 'cordis'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as EmailPlugin from '../src/index'

const smtp = vi.hoisted(() => ({ send: vi.fn(async (_mail: Record<string, string>) => ({ messageId: 'mock-id' })) }))
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: smtp.send }) } }))

const settings = {
  smtp: { host: 'smtp.example.com', port: 587, secure: false, auth: { user: 'test', pass: 'pw' } },
  from: 'bot@example.com', to: 'owner@example.com', ntqqOffline: false,
}
let ctx: Context
let tools: Map<string, any>

class FakeTools extends Service {
  constructor(ctx: Context) { super(ctx, 'tools') }
  register(tool: any) {
    tools.set(tool.name, tool)
    return () => { tools.delete(tool.name) }
  }
}

beforeEach(() => {
  ctx = new Context()
  tools = new Map()
  smtp.send.mockClear()
})
afterEach(async () => { await ctx.fiber.dispose() })

const owner = { chat: 'ntqq:1/g100', userId: '42', byOwner: true }
const member = { chat: 'ntqq:1/g100', userId: '7', byOwner: false }
const call = (args: Record<string, unknown>, session = owner) => {
  const tool = tools.get('owner_email')
  return tool.execute(tool.parameters(args), { session })
}

describe('owner_email', () => {
  it('registers with harness only, and asks the owner to approve others', async () => {
    const entry = await ctx.plugin(EmailPlugin, settings)
    expect(tools.size).toBe(0)
    await ctx.plugin(FakeTools)
    await vi.waitFor(() => expect(tools.size).toBe(1))
    const tool = tools.get('owner_email')
    expect(tool.needsApproval({}, { session: owner })).toBe(false)
    expect(tool.needsApproval({}, { session: member })).toBe(true)
    expect(tool.needsApproval({}, { session: {} })).toBe(true)
    await entry.dispose()
    expect(tools.size).toBe(0)
  })

  it('mails the configured address, saying where it came from and keeping line breaks', async () => {
    await ctx.plugin(EmailPlugin, settings)
    await ctx.plugin(FakeTools)
    await vi.waitFor(() => expect(tools.size).toBe(1))
    const result = await call({ subject: '服务器磁盘快满了', text: '剩余 2GB\n请清理 <logs>' }, member)
    expect(result).toEqual({ content: '已发到主人的邮箱：服务器磁盘快满了' })
    const mail = smtp.send.mock.calls[0][0]
    expect(mail).toMatchObject({ to: 'owner@example.com', subject: '[莉莉娅] 服务器磁盘快满了' })
    expect(mail.text).toContain('ntqq:1/g100')
    expect(mail.text).toContain('剩余 2GB\n请清理 <logs>')
    expect(mail.html).toContain('white-space:pre-wrap">剩余 2GB\n请清理 &#60;logs&#62;')
    expect(mail.html).not.toContain('（主人）')
  })

  it('fails clearly when mail is not set up or sending fails', async () => {
    await ctx.plugin(EmailPlugin, { ...settings, to: '' })
    await ctx.plugin(FakeTools)
    await vi.waitFor(() => expect(tools.size).toBe(1))
    expect(await call({ subject: 'x', text: 'y' })).toMatchObject({ isError: true, content: expect.stringContaining('收件人邮箱') })
    expect(smtp.send).not.toHaveBeenCalled()
  })

  it('reports SMTP errors', async () => {
    await ctx.plugin(EmailPlugin, settings)
    await ctx.plugin(FakeTools)
    await vi.waitFor(() => expect(tools.size).toBe(1))
    smtp.send.mockRejectedValueOnce(Object.assign(new Error('auth'), { code: 'EAUTH' }))
    expect(await call({ subject: 'x', text: 'y' })).toMatchObject({ isError: true, content: expect.stringContaining('SMTP 认证失败') })
  })
})
