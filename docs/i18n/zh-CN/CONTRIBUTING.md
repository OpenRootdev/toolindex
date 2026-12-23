# 提交清单

面向 AI 智能体的开放工具目录，涵盖技能、MCP 服务器、CLI、API、库、插件、工作流和 harness。每个条目直接链接来源，并说明设置、许可证或服务条款及审核范围。

## 添加工具的方式

1. **提交 pull request**（推荐）
2. **在网站上提交**
3. **通过智能体提交**（MCP 或 CLI）
4. **创建 issue**（仅作备用）

## 1. 提交 pull request

pull request 只添加一个文件：`data/listings/<id>.json`。全部步骤都可以在 GitHub 网站上完成，而且这样你会成为贡献者。

1. **打开[新建文件页面](https://github.com/OpenRootdev/toolindex/new/main/data/listings)。** GitHub 会自动为你创建一个副本（fork）。
2. **把文件命名为 `<id>.json`。** id 只能用小写字母、数字和连字符，例如 `my-tool`，且不能与已有的重复。
3. **粘贴[示例文件](https://github.com/OpenRootdev/toolindex/blob/main/docs/listing.example.json)**并填写内容。[AGENTS.md](../../../AGENTS.md) 解释了每个字段。
4. **提交更改建议**，然后点 **Create pull request**，并勾选检查清单。
5. **等待审核。** 先运行自动检查，然后由维护者审核并合并。列表会在下一次部署时上线。

### 图片和 GIF

徽标、截图和演示 GIF 均为可选，但**强烈推荐**——直观的预览能让访客一眼看懂你的工具用途。要添加截图或演示 GIF，把文件拖进 pull request 的描述框。GitHub 会上传每个文件并插入一个以 `https://github.com/user-attachments/assets/` 开头的链接。把这些链接复制到文件中的 `media`，每个都配上简短的 `alt` 文字，然后把更改提交到同一个 pull request。指向你自己仓库或 release 中图片的链接也可以。最多 6 项。

```json
"media": [
  {"url": "https://github.com/user-attachments/assets/…", "alt": "The tool answering a question in the terminal"}
]
```

## 2. 在网站上提交

创建账户，验证邮箱，并选择创作者名称。可以自定义名称、简介、网站和可选头像。你可以决定个人资料是否公开以及是否允许被索引。

保存一份私有草稿，然后申请审核。徽标、截图和演示 GIF 均为可选，但强烈推荐。在账户中查看状态和反馈。只有通过审核的版本才会公开；修改需要再次审核，期间上一个通过的版本保持可见。

[账户](https://toolindex.org/account/) · [指南](https://toolindex.org/submit/)

## 3. 通过智能体提交

把智能体连接到 MCP 端点，或使用 CLI（`npx toolindex`）。首次使用时，浏览器会打开登录或注册页面以及明确的授权页面。智能体可以管理你的个人资料、草稿和审核请求，但不能批准或发布提交。

[MCP 和 CLI](https://toolindex.org/developers/)

## 4. 创建 issue

只有在以上方式都不可用时：用提交表单创建一个 issue。

## 提交清单

说明具体任务、来源或官方文档、类型、分类、版本、许可证或条款、安装或连接步骤、认证要求及费用。切勿提交秘密信息。

[JSON example](../../listing.example.json)

## 审核与所有权

只有所有者可编辑或撤回提交。只有明确配置且邮箱已验证的审核员可发布。公开审核证据仅适用于所述范围，不保证所有模型或平台。拒绝反馈和待审核内容保持私有。

## 源码贡献

欢迎源码贡献。原始目录、审核记录及徽章记录保留在版本控制中；提交工具时请勿修改维护者记录。

```sh
python scripts/catalog.py validate
python -m unittest discover -s tests -v
python scripts/validate_i18n.py
npm ci --prefix backend
python scripts/catalog.py build
npm test --prefix backend
```

[README.md](README.md) · [Backend](../../../backend/README.md) · [Badge program](docs/badge-program.md)
