# DeepSeek Harness Plugins

DeepSeek Harness 自研插件集合。本仓库按插件分目录组织，每个插件均可独立安装到 DeepSeek Harness Desktop / Web。

## 插件列表

| 插件目录 | 包名 | 功能 | 说明 |
|---|---|---|---|
| [plugins/insight](./plugins/insight) | `dsh-plugin-insight` | 数据看板 & 轨迹可视化 | 左侧栏全局数据看板（Token / 缓存命中 / 平均输出速率 / 每日用量 / 活跃时段 / 耗时分布 / 多维排行）与会话内「轨迹洞察」按轮可视化视图 |

---

## 快速安装（给其他人使用）

### 方式一：在 DeepSeek Harness 界面中直接安装（推荐）

1. 打开 DeepSeek Harness → 左侧边栏 **「插件」** → 点击 **「添加插件」**。
2. 在输入框中填入 GitHub 子目录安装地址：
   ```text
   github:WiseWong6/deepseekHarnessPlugin#path:plugins/insight
   ```
   > 若使用 HTTPS 完整形式，也可填：
   > `https://github.com/WiseWong6/deepseekHarnessPlugin.git#path:plugins/insight`
3. 点击 **「安装」**，等待完成并自动启用。

### 方式二：通过 CLI 安装

```bash
dsh plugin add "github:WiseWong6/deepseekHarnessPlugin#path:plugins/insight"
```

### 方式三：克隆到本地开发 / 安装

```bash
git clone https://github.com/WiseWong6/deepseekHarnessPlugin.git
```

然后在 DeepSeek Harness **「添加插件」** 中直接填入本地路径：`<克隆目录>/plugins/insight`。

---

## 本地开发与校验

进入对应插件目录执行语法检查与单元测试：

```bash
cd plugins/insight
npm run check
```
