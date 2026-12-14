# 邮件通知

LuckyLillia 的独立插件 `@luckylillia-dev/plugin-ntqq-offline-email`，支持以下事件的 SMTP 邮件提醒：

- **NTQQ 账号掉线**（默认开启）：账号被踢下线、会话失效或持续断网超过 10 秒。
- **OneBot 11 连接断开**（可选）：正向 WebSocket、反向 WebSocket 或 HTTP `/_events` SSE 连接断开且超过确认延迟仍未恢复。
- **Milky 连接断开**（可选）：`/event` 的 WebSocket / SSE 事件流客户端全部断开且超过确认延迟仍未恢复。

设置页标题为“邮件通知”，地址通过插件卡片的“打开设置页”进入。配置 SMTP 主机、端口、加密方式、用户名、密码、收发邮箱及通知范围。密码通过宿主插件配置接口打码，支持保留或显式清空；可以在插件停用时保存草稿。启用后才能发送测试邮件，测试不要求 NTQQ 已登录，使用表单当前值，无需先保存。

首次登录或首次建立协议连接前不通知，主动退出、停用协议或停用适配器时不误报。同一次掉线/断连只发送一次，重新登录或重连后重新布防。停用或卸载本插件会移除监听、断网检测回调、断连定时器与测试邮件路由。

Bot 启动迁移把旧 `builtin:email-notification` 条目改为本包名，保留条目 ID、SMTP 配置、密码、开关、生效范围、消息顺序和界面偏好，不会自动安装或授予第三方信任。旧 `email.json` 同样迁到本包条目。

## 开发

```sh
npm install
npm run check
npm test
npm run build
npm pack --dry-run
```

开发环境通过已发布 NTQQ npm 包的公开类型契约编译；运行时只访问注入的协议服务，不导入 NTQQ 的实现或原生模块。发布包只包含 `lib`、说明和许可证。浏览器共享 React 与 WebUI SDK，样式随插件打包。
