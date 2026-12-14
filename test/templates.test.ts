import { describe, expect, it } from 'vitest'
import { formatAdapterDisconnectEmail, formatOfflineEmail, formatTestEmail } from '../src/service'

describe('email templates', () => {
  const bot = { uin: '123456', uid: 'u', nick: 'Bot<b>', timestamp: new Date('2026-12-03T06:05:11Z') }

  it('uses the fixed subject, signs with the footer and escapes values in the HTML', () => {
    const mail = formatOfflineEmail(bot, '<script>x</script> & 被踢下线')
    expect(mail.subject).toBe('幸运莉莉娅掉线通知')
    expect(mail.html).toContain('幸运莉莉娅 · NTQQ掉线邮件通知')
    expect(mail.text).toContain('幸运莉莉娅 · NTQQ掉线邮件通知')
    expect(mail.html).toContain('Bot&#60;b&#62;')
    expect(mail.html).toContain('&#60;script&#62;x&#60;/script&#62; &#38; 被踢下线')
    expect(mail.html).not.toContain('<script>')
    expect(mail.text).toContain('原因  <script>x</script> & 被踢下线')
    expect(mail.text).toContain('2026/12/3 14:05:11')
  })

  it('says so when QQ gives no reason, and uses the bare uin without a nickname', () => {
    const mail = formatOfflineEmail({ ...bot, nick: '' }, '  ')
    expect(mail.text).toContain('QQ 没有给出原因')
  })

  it('formats the test email', () => {
    const mail = formatTestEmail('2026/12/3 14:05:11')
    expect(mail.subject).toBe('幸运莉莉娅掉线通知：测试邮件')
    expect(mail.text).toContain('发送时间  2026/12/3 14:05:11')
  })

  it('formats OneBot 11 and Milky disconnect emails with optional custom name and account', () => {
    const obMail = formatAdapterDisconnectEmail({
      protocol: 'OneBot 11',
      transport: 'WebSocket 反向',
      name: 'AstrBot<1>',
      target: 'ws://127.0.0.1:6199/ws',
      account: { uin: '123456', nick: '莉莉娅' },
      reason: 'ECONNREFUSED (code 1006)',
      timestamp: new Date('2026-12-03T06:05:11Z'),
    })
    expect(obMail.subject).toBe('幸运莉莉娅 · OneBot 11 断连通知')
    expect(obMail.html).toContain('AstrBot&#60;1&#62;')
    expect(obMail.html).toContain('幸运莉莉娅 · 邮件通知')
    expect(obMail.text).toContain('账号  莉莉娅（123456）')
    expect(obMail.text).toContain('地址  ws://127.0.0.1:6199/ws')
    expect(obMail.text).toContain('原因  ECONNREFUSED (code 1006)')

    const milkyMail = formatAdapterDisconnectEmail({
      protocol: 'Milky',
      transport: 'WebSocket / SSE 事件流',
      target: '127.0.0.1:3010/event',
      timestamp: new Date('2026-12-03T06:05:11Z'),
    })
    expect(milkyMail.subject).toBe('幸运莉莉娅 · Milky 断连通知')
    expect(milkyMail.text).not.toContain('账号')
    expect(milkyMail.text).toContain('连接断开且超时未恢复')
  })
})
