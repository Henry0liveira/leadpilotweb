# LeadPilot — Criador de Sites

Abra Criador de Sites no menu ou use Criar site com IA no card do CRM / lista de prospecção. Selecione o lead, confirme a autorização para enviar os dados ao provedor externo e gere. A geração é iniciada manualmente, sem publicação automática. O site recebe somente nome, segmento, cidade e solicitação, mais HTML anterior em edições. Não envie dados pessoais, segredos ou conteúdo sem licença no prompt. O backend autentica o usuário e verifica associação ao workspace e acesso ao lead. A chave nunca entra no navegador.

Configure GLM_API_KEY como variável sensível no projeto Vercel leadpilot-web (Preview e Production conforme necessário), usando uma chave nova. Não use prefixo público. Endpoint fixo https://bansos.gratis/v1/chat/completions, modelo glm-5.4. A disponibilidade do serviço externo não é garantida. Gere e revise antes de exportar. A prévia é isolada; o HTML exportado não é sanitizado, revise o código antes de hospedá-lo. Rascunhos e até seis versões anteriores ficam no localStorage por conta/navegador, sem sincronização entre usuários. A limitação de requisições é local à instância serverless e não substitui uma cota global. Referências Maps exigem dados próprios/licenciados antes da geração.

Testes: npm test (inclui testes com respostas simuladas). A API real precisa de chave válida e teste autenticado.
