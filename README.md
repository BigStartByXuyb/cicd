# MW 插件系统 CI/CD

MW 插件系统共享流水线仓库，包含插件市场与桌面客户端的 GitLab CI 模板、GitHub Actions 工作流和校验脚本。

## GitLab CI

调用仓库的 `.gitlab-ci.yml` 只触发本仓库的下游流水线，并传入仓库路径、提交 SHA、MR 元数据和套件名。实际 job 全部在本仓库运行：

- `templates/common.yml` 定义中央流水线阶段、源码检出和共享设置。
- `templates/plugin-marketplace.yml` 定义插件市场检查、测试、审计、报告和通知任务。
- `templates/desktop-app.yml` 定义桌面客户端检查、构建、测试、审计、报告和通知任务。
- `templates/go-service.yml` 定义 Go 服务的结构检查、工具链与交叉编译、运行时测试与覆盖率、审计、报告和通知任务。

中央流水线通过 `CI_JOB_TOKEN` 检出调用仓库的指定提交。每个源码项目必须在 **Settings → CI/CD → Job token permissions** 中允许 `data_ai/cicd`。桌面客户端套件还会检出 `data_ai/plugins` 作为运行时夹具，因此插件项目也必须允许 `data_ai/cicd`。下游流水线按传入的完整 commit SHA 校验检出结果。

触发用户必须有权限在本项目启动下游流水线。密钥统一配置在本项目的 CI/CD Variables，并按用途隔离环境作用域：`*-audit` 配置 `ANTHROPIC_API_KEY`；`*-notify` 配置 `GITLAB_API_TOKEN`、`FEISHU_ADMIN_GITLAB_LOGINS`，以及 `FEISHU_APP_ID`、`FEISHU_APP_SECRET`、`FEISHU_RECIPIENT_MAP_JSON`。未配置完整飞书凭据或收件人映射时通知会跳过，不阻断代码检查。这些值不存放在仓库中；敏感变量使用 Masked 和 Protected。

Feishu 只发送两类流水线消息：检查结束后向映射的提交者发送一次最终 CI 结论；所有检查和语义审计均为 `PASS` 时，末尾验收阶段向 `FEISHU_ADMIN_GITLAB_LOGINS` 指定且已映射的管理员发送验收通知。`REVIEW` 虽不阻断 GitLab pipeline，但不算完整 `PASS`，不会触发管理员验收通知。最终结论包含普通建议标题、失败 job 直达链接和脱敏后的错误摘要，并链接到 GitLab MR 报告或报告 job 日志。收件人由 GitLab 登录名到飞书 `open_id`（`ou_` 开头）、`union_id`（`on_` 开头）或邮箱（含 `@`）的映射确定，只发私信，不使用群聊兜底；映射缺失的人不会收到私信。

飞书自建应用必须把收件人加入应用的**可用范围**，否则发送返回 `230013 Bot has NO availability to this user`。`union_id` 是租户级标识，同一租户下的应用共用；`open_id` 是按应用分配的，换应用后不能沿用。应用没有 `contact:user.id:readonly` 时无法按邮箱反查用户，映射表应直接填 `open_id` 或 `union_id`。

源码检出 job 只准备源码 artifact，不运行调用仓库代码；执行仓库代码的 job 不保留 `CI_JOB_TOKEN`。GitLab API 令牌仅用于回写调用仓库的 MR 报告，并须有对应项目的 MR notes 权限。

## GitHub Actions

`.github/workflows/` 保留插件市场和桌面客户端的 GitHub Actions 入口；套件实现位于 `projects/`，共用实现位于 `shared/`。

两套复用工作流与 GitLab 侧同一口径：每次运行向 PR 作者（push 事件按 pusher 解析）发送一次最终结论；确定性检查、语义审计、运行时测试均为 `success` 且最终结论为 `PASS` 时，另向仓库 owner（`github.repository_owner`）发送一条验收私信。只发私信，不使用群聊。

调用方需配置 `FEISHU_APP_ID`、`FEISHU_APP_SECRET`、`FEISHU_RECIPIENT_MAP_JSON`（GitHub 登录名 → `open_id`/`union_id`/邮箱）；`FEISHU_DEFAULT_CHAT_ID` 已不再使用。通知失败不改变代码检查的结论。

## 目录

- `templates/`：中央 GitLab 下游流水线模板。
- `projects/plugin-marketplace/`：插件市场流水线实现、校验规则和说明。
- `projects/desktop-app/`：桌面客户端流水线实现、校验规则和说明。
- `projects/go-service/`：Go 服务流水线实现、校验规则和说明。
- `shared/`：两套流水线共用的报告和通知实现。
