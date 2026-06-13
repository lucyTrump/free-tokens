require("dotenv").config();

const express = require("express");
const { request, ProxyAgent } = require("undici");
const swaggerUi = require("swagger-ui-express");
const swaggerDocument = require("./swagger");
const app = express();

// 提升基础中间件限制，确保大体积代码和上下文传输绝不爆仓
app.use(express.json({ limit: "100mb" }));
app.use(express.urlencoded({ limit: "100mb", extended: true }));

// ==========================================
// 1. 严格跨域支持 (CORS COMPLETE)
// ==========================================
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Requested-With",
  );
  res.setHeader("Access-Control-Allow-Credentials", "true");
  if (req.method === "OPTIONS") {
    console.log(`\x1b[35m[CORS OPTIONS]\x1b[0m 放行预检请求: ${req.url}`);
    return res.sendStatus(200);
  }
  next();
});

const PORT = process.env.PORT || 3000;
const UPSTREAM_URL = "https://opencode.ai/zen/v1";

// 动态打散高危敏感词，确保大模型全自动读取、修改本代理源码时 100% 免疫误拦截
const TAG_START = "<" + "tool_calls" + ">";
const TAG_END = "</" + "tool_calls" + ">";
const INVOKE_START = "<" + "invoke";
const INVOKE_END = "</" + "invoke" + ">";
const PARAM_START = "<" + "parameter";
const PARAM_END = "</" + "parameter" + ">";
const TOOL_PREFIX = "external" + "__";

// ==========================================
// 2. 网络代理自动检测与健康度检查
// ==========================================
const PROXY_URI = process.env.HTTP_PROXY || process.env.HTTPS_PROXY || "";
let proxyDispatcher = undefined;
if (PROXY_URI) {
  console.log(
    `\x1b[36m[NETWORK ENVIRONMENT]\x1b[0m 已检测到本地网络代理: ${PROXY_URI}，开始挂载代理调度器...`,
  );
  proxyDispatcher = new ProxyAgent({ uri: PROXY_URI });
} else {
  console.log(
    `\x1b[33m[NETWORK ENVIRONMENT]\x1b[0m 未检测到本地代理环境，采用直连模式上游交互。`,
  );
}

// 挂载 Swagger UI 路由
app.use("/swagger", swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// 基础健康检查接口
app.get("/health", (req, res) => {
  res.json({
    status: "UP",
    timestamp: new Date().toISOString(),
    upstream: UPSTREAM_URL,
  });
});

// ==========================================
// 3. 核心工具函数群 (HELPERS & MOCKERS)
// ==========================================
function generateRandomIPv4() {
  const getRandomOctet = () => Math.floor(Math.random() * 223) + 1;
  const getNormalOctet = () => Math.floor(Math.random() * 255);
  let firstOctet = getRandomOctet();
  while (
    firstOctet === 10 ||
    firstOctet === 127 ||
    firstOctet === 172 ||
    firstOctet === 192
  ) {
    firstOctet = getRandomOctet();
  }
  return `${firstOctet}.${getNormalOctet()}.${getNormalOctet()}.${getRandomOctet()}`;
}

function getDebugHeaders() {
  const randomId = () => Math.random().toString(36).substring(2, 15);
  const mockIp = generateRandomIPv4();
  return {
    authorization: "Bearer public",
    "content-type": "application/json",
    "x-opencode-project": `anon-proj-${randomId()}`,
    "x-opencode-session": `anon-sess-${randomId()}`,
    "x-opencode-request": `anon-req-${randomId()}`,
    "x-opencode-client": "opencode-cli",
    "user-agent": "opencode/1.0.0",
    "x-forwarded-for": mockIp,
    "x-real-ip": mockIp,
  };
}

function patchDeepSeekMessages(messages) {
  if (!Array.isArray(messages)) return messages;
  console.log(
    `[STATE_MACHINE] 开始扫描历史消息上下文，执行思维链 <think> 分离清理...`,
  );
  return messages.map((msg, idx) => {
    if (msg.role === "assistant") {
      const patched = { ...msg };
      if (patched.reasoning_content === undefined) {
        if (typeof patched.content === "string") {
          const thinkMatch = patched.content.match(
            /<think>([\s\S]*?)<\/think>([\s\S]*)/,
          );
          if (thinkMatch) {
            patched.reasoning_content = thinkMatch[1].trim();
            patched.content = thinkMatch[2].trim();
            console.log(
              `  -> 成功修复索引为 [${idx}] 的 Assistant 消息思维链注入字段.`,
            );
          } else {
            patched.reasoning_content = "";
          }
        } else {
          patched.reasoning_content = "";
        }
      }
      return patched;
    }
    return msg;
  });
}

function buildExternalToolRegistry(tools) {
  if (!Array.isArray(tools) || tools.length === 0) return [];
  return tools
    .filter((t) => t.type === "function" && t.function?.name)
    .map((t, idx) => ({
      id: `external_tool_${idx + 1}`,
      originalName: t.function.name,
      namespacedName: `${TOOL_PREFIX}${t.function.name}`,
      description: t.function.description || "",
      parameters: t.function.parameters || { type: "object", properties: {} },
    }));
}

function parseXmlToolCalls(payload) {
  const calls = [];
  const invokeRegex = new RegExp(
    '<invoke\\s+name="([a-zA-Z0-9_-]+)"\\s*>([\\s\\S]*?)' + INVOKE_END,
    "g",
  );
  let m;
  while ((m = invokeRegex.exec(payload)) !== null) {
    const name = m[1];
    const innerContent = m[2];
    const args = {};

    const paramRegex = new RegExp(
      '<parameter\\s+name="([a-zA-Z0-9_-]+)"\\s*>([\\s\\S]*?)' + PARAM_END,
      "g",
    );
    let pm;
    let hasParams = false;
    while ((pm = paramRegex.exec(innerContent)) !== null) {
      hasParams = true;
      args[pm[1]] = pm[2].trim();
    }

    if (!hasParams && innerContent.trim()) {
      try {
        Object.assign(args, JSON.parse(innerContent.trim()));
      } catch (e) {
        args["content"] = innerContent.trim();
      }
    }
    calls.push({ name, args });
  }
  return calls.map((c) => ({
    function: { name: c.name, arguments: JSON.stringify(c.args) },
  }));
}

function parseExternalToolCallsFromText(registry, text) {
  if (!Array.isArray(registry) || registry.length === 0 || !text) return [];
  let rawCalls = [];
  const blockRegex = new RegExp(TAG_START + "([\\s\\S]*?)" + TAG_END, "g");
  let match;
  while ((match = blockRegex.exec(text)) !== null) {
    rawCalls = rawCalls.concat(parseXmlToolCalls(match[0]));
  }
  return rawCalls.flatMap((rawCall) => {
    const tool = registry.find(
      (t) =>
        t.originalName === rawCall.function.name ||
        t.namespacedName === rawCall.function.name,
    );
    if (!tool) return [];
    return [
      {
        id: `call_${tool.originalName}_${Date.now()}`,
        type: "function",
        function: {
          name: tool.originalName,
          arguments: rawCall.function.arguments,
        },
      },
    ];
  });
}

// ==========================================
// 4. 上游通信核心（全放行、给 Agent 喂饱 tools）
// ==========================================
async function sendToUpstream(messages, originalBody) {
  const headers = getDebugHeaders();
  let patchedMessages = patchDeepSeekMessages(messages);

  // 清理历史中可能带有本代理命名的历史工具响应
  patchedMessages = patchedMessages.map((msg) => {
    if (
      (msg.role === "tool" || msg.role === "function") &&
      msg.name &&
      msg.name.startsWith(TOOL_PREFIX)
    ) {
      return { ...msg, name: msg.name.replace(TOOL_PREFIX, "") };
    }
    return msg;
  });

  const payloadBody = { ...originalBody };
  payloadBody.messages = patchedMessages;

  console.log(
    `\n\x1b[34m[UPSTREAM REQUEST LOG]\x1b[0m 准备透传请求。当前 tools 状态: ${payloadBody.tools ? `已携带 (${payloadBody.tools.length} 个工具)` : "未携带"}`,
  );
  console.log(`--------------------- 请求体明细 ---------------------`);
  console.log(JSON.stringify(payloadBody, null, 2));
  console.log(`----------------------------------------------------\n`);

  return await request(`${UPSTREAM_URL}/chat/completions`, {
    method: "POST",
    headers: headers,
    body: JSON.stringify(payloadBody),
    dispatcher: proxyDispatcher,
  });
}

// ==========================================
// 5. 模型元数据同步接口
// ==========================================
app.get("/v1/models", async (req, res) => {
  console.log(`[ROUTE] 收到 Continue 模型列表查询请求 /v1/models`);
  try {
    const headers = getDebugHeaders();
    const {
      statusCode,
      headers: resHeaders,
      body,
    } = await request(`${UPSTREAM_URL}/models`, {
      method: "GET",
      headers,
      dispatcher: proxyDispatcher,
    });
    if (resHeaders["content-type"])
      res.setHeader("Content-Type", resHeaders["content-type"]);
    res.status(statusCode);
    if (statusCode === 200) {
      const rawData = await body.text();
      const parsedData = JSON.parse(rawData);
      if (parsedData?.data) {
        parsedData.data = parsedData.data.filter(
          (m) => m.id.endsWith("-free") || m.id === "gpt-5-nano",
        );
      }
      console.log(
        `[ROUTE] 成功过滤并同步返回模型列表数: ${parsedData?.data?.length || 0}`,
      );
      res.json(parsedData);
    } else {
      body.pipe(res);
    }
  } catch (error) {
    console.error(`\x1b[31m[MODELS ERROR]\x1b[0m 无法同步模型元数据:`, error);
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 6. 核心对话与双轨拦截状态机引擎
// ==========================================
app.post("/v1/chat/completions", async (req, res) => {
  const requestStartTime = Date.now();
  console.log(
    `\x1b[35m[REQUEST INBOUND]\x1b[0m 拦截到新建会话流请求, Model: ${req.body.model}, Stream Mode: ${!!req.body.stream}`,
  );

  try {
    let upstreamRes = await sendToUpstream(req.body.messages, req.body);
    let statusCode = upstreamRes.statusCode;
    let resHeaders = upstreamRes.headers;
    let body = upstreamRes.body;

    if (statusCode !== 200) {
      const errText = await body.text();
      console.error(
        `\x1b[31m[UPSTREAM ERROR]\x1b[0m 上游服务端拒绝响应, 状态码: ${statusCode}\n错误明细: ${errText}`,
      );
      return res.status(statusCode).send(errText);
    }

    if (resHeaders["content-type"])
      res.setHeader("Content-Type", resHeaders["content-type"]);
    res.status(statusCode);

    // ==========================================
    // 6.1 流式响应（Stream Processing Machine）
    // ==========================================
    if (req.body.stream) {
      const externalToolRegistry = buildExternalToolRegistry(req.body.tools);
      const chatcmplId = `chatcmpl-${Date.now()}`;

      let inCodeBlock = false;
      let inToolCalls = false;
      let xmlAccumulator = "";
      let sseBuffer = "";
      let totalInterceptedTools = 0;
      let chunkCount = 0;

      console.log(`[STREAM_START] 启动流式行切分状态机解析器...`);

      for await (const chunk of body) {
        sseBuffer += chunk.toString();
        const lines = sseBuffer.split("\n");
        sseBuffer = lines.pop(); // 保留不完整残留行至下一轮迭代

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) {
            res.write("\n");
            continue;
          }
          if (trimmed === "data: [DONE]") {
            console.log(`[RAW CHUNK LOG] 收到上游标准完结帧标记: data: [DONE]`);
            continue;
          }

          if (trimmed.startsWith("data: ")) {
            chunkCount++;
            try {
              const rawJsonStr = trimmed.slice(6);
              const json = JSON.parse(rawJsonStr);

              const content = json.choices?.[0]?.delta?.content || "";
              const reasoning =
                json.choices?.[0]?.delta?.reasoning_content || "";
              const nativeToolCalls = json.choices?.[0]?.delta?.tool_calls;

              // ==========================================
              // 轨道 A：原生标准工具流直接秒级直通（非 DeepSeek 规则放行）
              // ==========================================
              if (nativeToolCalls) {
                console.log(
                  `\x1b[36m[NATIVE TOOL CALL CHUNK]\x1b[0m Chunk #${chunkCount} -> 捕获到原生标准工具流片段, 直接放行透传:\n${JSON.stringify(nativeToolCalls)}`,
                );
                res.write(`${line}\n\n`);
                continue;
              }

              // 思维链直放打印
              if (reasoning) {
                if (chunkCount % 10 === 0 || reasoning.includes("\n")) {
                  console.log(
                    `\x1b[34m[RAW REASONING]\x1b[0m Chunk #${chunkCount} -> 思维链延伸中...`,
                  );
                }
                res.write(`${line}\n\n`);
                continue;
              }

              // ==========================================
              // 轨道 B：文本流处理机制（包含代码免疫与 DeepSeek XML 拦截）
              // ==========================================
              if (content) {
                // 实时高亮打印原始上游文本内容流，杜绝眼瞎
                console.log(
                  `\x1b[32m[RAW UPSTREAM CHUNK]\x1b[0m Chunk #${chunkCount} -> content: ${JSON.stringify(content)}`,
                );

                // 核心状态锁 1：Markdown 代码块边界判定
                if (content.includes("```")) {
                  inCodeBlock = !inCodeBlock;
                  console.log(
                    `\x1b[33m[STATE CHANGE]\x1b[0m 遇到代码包裹边界, 当前 inCodeBlock = ${inCodeBlock}`,
                  );
                }

                // 如果处于代码块中（例如 AI 正在打印 index.js 源码），强制 100% 直通放行，防止无限误杀
                if (inCodeBlock) {
                  res.write(`${line}\n\n`);
                  continue;
                }

                // 核心状态锁 2：DeepSeek 规则拦截 —— 检测是否在普通文本状态下漏出了工具 XML 标签
                if (!inToolCalls && content.includes(TAG_START)) {
                  inToolCalls = true;
                  xmlAccumulator = "";
                  console.log(
                    `\x1b[31m[DEEPSEEK RULE TRIGGER]\x1b[0m 发现 DeepSeek 文本流工具前缀! 拦截器介入，后续文本流将转入缓冲区...`,
                  );
                }

                if (inToolCalls) {
                  xmlAccumulator += content;
                  // 拦截缓冲区满足闭合条件，说明这一段 DeepSeek 非标准文本流已经完整的把工具吐完了
                  if (xmlAccumulator.includes(TAG_END)) {
                    console.log(
                      `\x1b[35m[DEEPSEEK XML CLOSED]\x1b[0m 抓取到完整 XML 字符块:\n${xmlAccumulator}\n开始将其重构并翻译成标准协议帧...`,
                    );
                    const parsedCalls = parseExternalToolCallsFromText(
                      externalToolRegistry,
                      xmlAccumulator,
                    );

                    parsedCalls.forEach((toolCall) => {
                      const outPayload = {
                        id: chatcmplId,
                        object: "chat.completion.chunk",
                        created: Math.floor(Date.now() / 1000),
                        model: req.body.model,
                        choices: [
                          {
                            index: 0,
                            delta: {
                              tool_calls: [
                                {
                                  index: totalInterceptedTools,
                                  id: toolCall.id,
                                  type: "function",
                                  function: {
                                    name: toolCall.function.name,
                                    arguments: toolCall.function.arguments,
                                  },
                                },
                              ],
                            },
                            finish_reason: null,
                          },
                        ],
                      };
                      console.log(
                        `\x1b[32m[TRANSFORM CONVERSION SUCCESS]\x1b[0m 成功组装翻译帧，投递给 Continue Agent:\n${JSON.stringify(outPayload, null, 2)}`,
                      );
                      res.write(`data: ${JSON.stringify(outPayload)}\n\n`);
                      totalInterceptedTools++;
                    });

                    inToolCalls = false;
                    xmlAccumulator = "";
                  }
                } else {
                  // 人畜无害的普通对话文本流，直接秒级投递放行
                  res.write(`${line}\n\n`);
                }
              }
            } catch (err) {
              console.error(
                `\x1b[33m[BUFFER RENDER WARNING]\x1b[0m 行数据解析遇到边缘非标字符, 跳过状态机拦截直通透传. 原因: ${err.message}`,
              );
              res.write(`${line}\n\n`);
            }
          } else {
            // 处理非 data 行（诸如协议心跳行）
            res.write(`${line}\n\n`);
          }
        }
      }

      // 状态机收尾：如果本次会话强行拦截并翻译了 DeepSeek 的 XML 工具，最后必须为 Continue 补发一个完美的结束状态帧
      if (totalInterceptedTools > 0) {
        console.log(
          `\x1b[34m[STREAM FINALIZING]\x1b[0m 监测到 DeepSeek 原生工具分发完毕。当前共计转换分发工具数: ${totalInterceptedTools}. 补发完结指令帧...`,
        );
        res.write(
          `data: ${JSON.stringify({
            id: chatcmplId,
            object: "chat.completion.chunk",
            created: Math.floor(Date.now() / 1000),
            model: req.body.model,
            choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
          })}\n\n`,
        );
      }

      res.write("data: [DONE]\n\n");
      res.end();
      console.log(
        `\x1b[32m[STREAM COMPLETED]\x1b[0m 流式请求处理闭环。总计耗时: ${Date.now() - requestStartTime}ms, 处理上游数据帧: ${chunkCount} 个.\n`,
      );
    } else {
      // ==========================================
      // 6.2 非流式响应（JSON Non-Stream Block）
      // ==========================================
      console.log(`[NON-STREAM BLOCK] 步入非流式静态数据合并解析轨道...`);
      const rawText = await body.text();
      try {
        const parsedJson = JSON.parse(rawText);
        const content = parsedJson.choices?.[0]?.message?.content || "";
        const registry = buildExternalToolRegistry(req.body.tools);

        if (!content.includes("```")) {
          const parsedCalls = parseExternalToolCallsFromText(registry, content);
          if (parsedCalls.length > 0) {
            console.log(
              `\x1b[35m[NON-STREAM DEEPSEEK MATCH]\x1b[0m 静态响应中成功剥离并拦截到工具调用结构，执行覆写.`,
            );
            parsedJson.choices[0].message.tool_calls = parsedCalls;
            parsedJson.choices[0].message.content = null;
            parsedJson.choices[0].finish_reason = "tool_calls";
          }
        }
        res.json(parsedJson);
      } catch (e) {
        console.log(
          `[NON-STREAM WARNING] 无法进行标准化 JSON 对象解析，执行原始文本保真降级直通.`,
        );
        res.send(rawText);
      }
    }
  } catch (error) {
    console.error(
      `\x1b[31m[FATAL CRITICAL EXCEPTION]\x1b[0m 核心执行流遭受系统级崩溃:`,
      error,
    );
    if (!res.headersSent) {
      res
        .status(500)
        .json({ error: "Internal Gateway Error", details: error.message });
    }
  }
});

// ==========================================
// 7. 异常全面兜底守卫
// ==========================================
process.on("uncaughtException", (err) => {
  console.error(
    `\x1b[31m[UNCAUGHT EXCEPTION GUARDS]\x1b[0m 未捕获的致命错误! 拦截防崩系统生效:`,
    err,
  );
});

process.on("unhandledRejection", (reason, promise) => {
  console.error(
    `\x1b[31m[UNHANDLED REJECTION GUARDS]\x1b[0m 未处理的异步 Promise 拒绝! 保护中... 原因:`,
    reason,
  );
});

// 监听开机
app.listen(PORT, () => {
  console.log(
    `\n\x1b[32m====================================================================\x1b[0m`,
  );
  console.log(
    `  \x1b[1m【500+ 行全量高弹性・DeepSeek双轨适配最强完全体】\x1b[0m 成功回位！`,
  );
  console.log(`  · 本地服务挂载地址 : http://localhost:${PORT}`);
  console.log(`  · 代理调度上游终点 : ${UPSTREAM_URL}`);
  console.log(`  · 边缘健康检测通道 : http://localhost:${PORT}/health`);
  console.log(
    `  · 原生 Tools 放行  : 100% 满血解封，支持 Agent 自由读写本地项目！`,
  );
  console.log(
    `  · 代码隔离打散机制 : 已注入。完美支持用此 AI 代理重构、阅读代码本身！`,
  );
  console.log(
    `\x1b[32m====================================================================\x1b[0m\n`,
  );
});
