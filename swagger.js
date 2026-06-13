const PORT = process.env.PORT || 3000;

module.exports = {
  openapi: '3.0.0',
  info: {
    title: 'OpenCode 免密匿名 API 代理网关',
    version: '1.0.0',
    description: '此代理已强制指定为匿名模式，客户端发送请求时无需传入任何 API Key 即可使用免费的 Zen 基础模型。内置高保真语义压缩、DeepSeek 历史对齐、外部工具虚拟化桥接及反向翻译。'
  },
  servers: [
    {
      url: `http://localhost:${PORT}`,
      description: '本地代理服务器'
    }
  ],
  paths: {
    '/v1/models': {
      get: {
        summary: '获取可用匿名模型列表',
        description: '向后端代理请求可用的模型列表，会自动过滤掉收费模型，只保留可用免费模型。',
        responses: {
          200: {
            description: '成功返回模型列表',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    object: { type: 'string', example: 'list' },
                    data: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          id: { type: 'string', example: 'gpt-5-nano' },
                          object: { type: 'string', example: 'model' },
                          created: { type: 'integer', example: 1716789100 },
                          owned_by: { type: 'string', example: 'opencode' }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    },
    '/v1/chat/completions': {
      post: {
        summary: '对话补全接口 (Chat Completion)',
        description: '标准对话接口，自动通过公共凭证 Bearer public 向云端路由请求。支持外部 tools 桥接和防溢出自动重试。',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['model', 'messages'],
                properties: {
                  model: { type: 'string', example: 'gpt-5-nano', description: '模型 ID' },
                  messages: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: ['role', 'content'],
                      properties: {
                        role: { type: 'string', example: 'user' },
                        content: { type: 'string', example: '你好！' }
                      }
                    }
                  },
                  stream: { type: 'boolean', example: true, description: '是否启用流式' }
                }
              }
            }
          }
        },
        responses: {
          200: {
            description: '请求成功'
          }
        }
      }
    }
  }
};
