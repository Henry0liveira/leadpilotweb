# LeadPilot — Website Studio / Gemini

O motor usa Gemini generateContent, com chave GEMINI_API_KEY exclusivamente no servidor e GEMINI_MODEL configurável (fallback gemini-2.5-flash). Studio Premium usa responseMimeType JSON e responseSchema; modo Autoral permite HTML livre. Cotas e custos dependem da conta Google. Não há fallback para outro provedor.

A pesquisa comercial consulta Place Details pelo Place ID vinculado ao CRM, incluindo telefone, nota, quantidade de avaliações, site, fotos, avaliações disponíveis e atribuições. Fotos são consultadas sob demanda pela API autenticada; os resultados ficam temporariamente em memória da interface, não no localStorage, briefing, HTML exportado ou requisição Gemini. O Google Places não oferece uma lista completa de redes sociais; o campo websiteUri pode apontar para uma rede. Leads sem Place ID têm link para busca manual. Use somente informações e imagens próprias ou autorizadas na geração e exportação; confirme direitos de terceiros e termos Google. Consulte custos do Places, em particular avaliações e fotos. Não há scraping de Maps.

O Studio mantém os três layouts, ilustrações conceituais, foto própria opcional, menu responsivo, animações com reduced motion, histórico local e exportação. A publicação automática permanece pendente. Testes usam mocks, não chamadas reais.
