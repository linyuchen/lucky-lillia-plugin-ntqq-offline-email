import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, X } from 'lucide-react'

// Labels match the settings form (config.ts), so each row points at the field to fill
const ROWS: { label: string; value?: string; note?: string }[] = [
  { label: 'SMTP 服务器', value: 'smtp.qq.com' },
  { label: '端口', value: '587' },
  { label: '加密方式', value: 'STARTTLS', note: '端口填 465 时选 SSL/TLS' },
  { label: '用户名', value: '1234567890@qq.com', note: '你的 QQ 邮箱地址' },
  { label: '密码', note: '填 QQ 邮箱的授权码，不是 QQ 的登录密码。授权码在 QQ 邮箱的设置里开启 SMTP 服务后生成' },
  { label: '发件人邮箱', note: '和用户名一样' },
  { label: '收件人邮箱', note: '接收掉线通知的邮箱，可以和发件人相同' },
]

export const GuideDialog: React.FC<{ onClose(): void }> = ({ onClose }) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div data-plugin-ui="@luckylillia-dev/plugin-ntqq-offline-email" className="fixed inset-0 scrim flex items-center justify-center p-3 sm:p-4" style={{ zIndex: 9000 }} onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="设置向导"
        className="glass glass-thick r-window glass-pop w-full max-w-lg max-h-[85dvh] flex flex-col overflow-hidden"
        onClick={event => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center gap-3 p-4 sm:p-5 hairline-b">
          <div className="w-10 h-10 shrink-0 rounded-xl gradient-primary-br flex items-center justify-center">
            <BookOpen size={20} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-lg font-semibold text-theme">设置向导</h3>
            <p className="text-xs text-theme-hint mt-0.5">以 QQ 邮箱为例</p>
          </div>
          <button type="button" title="关闭" aria-label="关闭" onClick={onClose} className="shrink-0 p-2 -m-2 text-theme-hint hover:text-theme transition-colors">
            <X size={20} />
          </button>
        </div>
        <div className="overflow-y-auto p-4 sm:p-5 min-h-0">
          <dl className="grid grid-cols-1 sm:grid-cols-[auto_1fr] sm:gap-x-5 gap-y-3 text-sm">
            {ROWS.map(row => (
              <div key={row.label} className="flex flex-col sm:contents gap-1 min-w-0">
                <dt className="text-theme-secondary font-medium sm:font-normal whitespace-nowrap">{row.label}</dt>
                <dd className="m-0 min-w-0 text-theme break-words [overflow-wrap:anywhere]">
                  {row.value && <code className="font-mono text-[13px] px-1.5 py-0.5 rounded-md bg-black/5 dark:bg-white/10 select-all break-all">{row.value}</code>}
                  {row.value && row.note && <span className="text-theme-secondary">，</span>}
                  {row.note && <span className="text-theme-secondary">{row.note}</span>}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 mb-0 text-sm text-theme-secondary break-words">填好后点「发送测试邮件」，收到了就说明设置对了。</p>
        </div>
        <div className="flex shrink-0 justify-end p-4 hairline-t">
          <button type="button" onClick={onClose} className="btn-primary whitespace-nowrap shrink-0">知道了</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
