# FoodControl V2 — release isolada

Esta versão foi promovida para `main` somente depois da reconstrução de um banco descartável, dos testes da aplicação e da publicação controlada no Lovable Cloud.

## Incluído nesta fase

- Checkout próprio com preço recalculado no servidor e token idempotente contra pedidos duplicados.
- Dinheiro ou cartão no recebimento; nenhuma cobrança online.
- Entrega ou retirada, pedido imediato ou agendado.
- Carrinho persistente, busca no cardápio, adicionais com quantidade e “pedir novamente”.
- Cupons percentuais ou de valor fixo, com validade, pedido mínimo e limite de usos.
- Central de pedidos com SLA visual, detalhes, alerta sonoro opcional e fluxo operacional.
- Acompanhamento público seguro por restaurante e pedido, sem abrir leitura anônima das tabelas.
- Remoção das políticas legadas que expunham pedidos e aceitavam inserções anônimas diretas.
- Validação no PR com banco Supabase local descartável e testes pgTAP, sem credenciais de produção.
- WhatsApp individual por restaurante via QR Code/Evolution API.
- Respostas determinísticas para cardápio, status e atendimento humano, sem IA externa.
- Consentimento explícito no checkout para avisos transacionais do pedido pelo WhatsApp.
- Caixa de conversas com não lidas, atendimento humano, etiquetas, notas internas e arquivamento.
- Mensagens editáveis por etapa do pedido, registro de envio/entrega/leitura, falha e reenvio idempotente.
- QR Code baixável para o cardápio público e banner configurável pelo restaurante.
- Sinalização de itens vegetarianos, veganos, sem glúten, sem lactose e picantes.
- Pesquisa pós-entrega com nota, comentário e intenção de comprar novamente.
- Painel de crescimento calculado com pedidos, recorrência, satisfação e clientes inativos reais.
- Segmentos de clientes recorrentes, VIP e inativos há 30 dias.
- Landing page responsiva refeita com demonstração visual do produto e mensagens compatíveis com o que já existe no sistema.
- Demo reorganizada para desktop e celular, com navegação móvel e identificação permanente de dados fictícios.
- Área de acesso e estrutura autenticada modernizadas, incluindo navegação móvel sem alterar as rotas existentes.
- Telefone, WhatsApp, CNPJ e e-mail com formatação, normalização e validação tanto nos formulários quanto no recebimento público de pedidos.
- Convites e credenciais fictícios removidos: a interface não afirma mais que enviou acesso sem um fluxo real e seguro no backend.
- Superadmin separado em `/superadmin`, fora da navegação dos restaurantes e marcado para não ser indexado.
- Visão proprietária detalhada com MRR, restaurantes, pedidos, volume, clientes, WhatsApp, satisfação, ranking e pendências operacionais calculados com dados reais.
- Lista global com busca e filtros, resumo de 30 dias, detalhe de contato, cardápio, equipe, plano, status e conexão de cada restaurante.
- Cadastro administrativo de restaurante validado no servidor, sem criar senha fictícia e sem expor a chave de serviço no navegador.
- Todas as consultas e alterações globais exigem sessão válida e confirmação de `is_super_admin()` antes do uso do cliente administrativo.
- Planos controlados no SuperAdmin pelo número real de pedidos do mês, com faixa, projeção, excedente, ciclo, valor e observação contratual — sem créditos artificiais.
- Central de integrações no SuperAdmin com prompts seguros para personalização no Lovable, configuração da Evolution API, preparação da API oficial da Meta e implantação de webhooks de assinatura.
- Diagnóstico da Evolution exibe somente presença dos secrets e domínio da API; a chave nunca retorna ao navegador. O teste autenticado e restrito ao SuperAdmin apenas consulta o provedor, sem criar ou desconectar instâncias.
- Guia separa o checkout do consumidor em `/pedir/:slug` do checkout externo usado para cobrar a assinatura do restaurante, incluindo assinatura, idempotência, reembolso, chargeback e checklist de homologação.
- Cardápio profissional com estados de rascunho, publicado e arquivado, sem apagar o histórico comercial do produto.
- Grupos reutilizáveis de variações e complementos, com mínimo/máximo de escolhas, opções obrigatórias, quantidade, preço e custo adicional.
- As mesmas personalizações são aplicadas no cardápio público, no salão e no balcão; a seleção e o preço são recalculados no banco antes de criar o pedido.
- Produtos podem ser duplicados como rascunho, categorias podem ser renomeadas e combos agora aceitam foto, edição e arquivamento.
- Fotos de produto e combo são validadas, redimensionadas para até 1.600 px e convertidas para WebP antes do upload.
- A demo pública expõe a nova estrutura de grupos e variações sem permitir mutações em dados reais.
- Atribuição de motoboy passa pelo backend autenticado, muda o pedido para “saiu”, dispara o aviso autorizado no WhatsApp e evita dupla reserva do entregador.
- Ao entregar ou cancelar a última rota ativa, o motoboy volta automaticamente para “disponível”.
- Demo de entregas usa uma prévia operacional própria, sem fingir uma integração externa de mapas.
- Pedidos conversacionais no WhatsApp com catálogo e preços sempre validados no servidor; o SuperAdmin do aluno controla modelo, prompt, limite e ativação, enquanto a chave permanece em secret de backend.
- Recuperação automática de carrinho somente após consentimento explícito, com link opaco, validade de 72 horas, opt-out e tentativas idempotentes.
- Motor de pizza com tamanhos, sabores, bordas, meio a meio e regra do maior valor aplicada no frontend e novamente dentro da transação do pedido.
- Entrega por bairro ou por raio/geolocalização, com distância e taxa recalculadas no servidor.
- Promoções por dia e horário, inclusive janela que atravessa a meia-noite, compre e ganhe e cashback creditado após a entrega.
- Inbox assinada do iFood, deduplicação, polling de contingência, importação no Kanban e avanço de status sem regressão por evento fora de ordem.
- Conclusão V2.7 do pedido é atômica: preço, cupom, promoção, mínimo, consentimento e carrinho convertido confirmam juntos ou são revertidos juntos.

## Mantido fora desta fase

- PIX ou cartão online.
- Fiscal, NFC-e/SAT.
- PDV/TEF e impressão avançada.
- Roteirização logística avançada e integrações com marketplaces além do iFood.

## Ativação controlada

1. Publicar primeiro em ambiente de preview/staging.
2. Aplicar `supabase/migrations/20261021213000_foodcontrol_v2_core.sql` no banco de preview.
3. Aplicar `supabase/migrations/20261021234000_foodcontrol_growth_loop.sql` no banco de preview.
4. Configurar `EVOLUTION_API_URL` e `EVOLUTION_API_KEY` apenas nos segredos do backend.
5. Aplicar `supabase/migrations/20261022143000_foodcontrol_operations_v21.sql` no banco de preview.
6. Aplicar `supabase/migrations/20261022181500_foodcontrol_whatsapp_billing_v22.sql` no banco de preview.
7. Validar um restaurante de teste: QR próprio, mensagem recebida, opt-in do checkout, mudança de status, entrega/leitura, reenvio e resposta humana.
8. Validar salão, balcão, bairros, taxas, mínimos, motoboys e pagamentos presenciais.
9. Validar QR do cardápio, banner, etiquetas alimentares e feedback somente depois da entrega.
10. Reenviar o mesmo pedido com o mesmo token e confirmar que existe apenas um pedido, um incremento de cliente e um uso de cupom.
11. Confirmar que os painéis exibem apenas dados reais do restaurante de teste.
12. Conferir visualmente a landing page, a demo, o acesso e a área autenticada em celular e desktop.
13. Conferir `/superadmin` com uma conta comum (deve negar acesso) e com a conta proprietária (deve abrir a central).
14. No SuperAdmin, validar consumo do mês, projeção, faixa contratada e ajuste do plano de um restaurante.
15. Só depois promover a mesma revisão para produção.
16. Em `/master/integracoes`, confirmar que nenhum secret aparece no navegador, copiar o prompt da Evolution, salvar os valores pelo formulário seguro do Lovable e executar o teste de conexão.
17. Não apresentar Meta Cloud API ou checkout de assinatura como ativos enquanto o provedor específico, o webhook assinado e os eventos reais ainda não tiverem sido homologados.
18. Aplicar `supabase/migrations/20261022235900_foodcontrol_menu_pro_v26.sql` antes de publicar o frontend V2.6.
19. Criar num restaurante de teste os grupos `Tamanho` e `Adicionais`, atribuí-los a um produto e validar mínimo, máximo, preço e snapshot no pedido.
20. Repetir o teste pelo cardápio público, salão e balcão; rascunhos e arquivados nunca devem aparecer para compra.
21. Enviar uma imagem grande e confirmar a conversão para WebP, o fallback visual e a abertura no celular.
22. Aplicar `supabase/migrations/20261023120000_foodcontrol_delivery_v27.sql` antes de publicar o frontend V2.7.
23. No SuperAdmin, configurar `OPENAI_API_KEY`, `IFOOD_CLIENT_ID`, `IFOOD_CLIENT_SECRET` e `CRON_SECRET` pelos secrets seguros do Lovable, sem usar variáveis `VITE_`.
24. Agendar POST autenticado para `/api/jobs/abandoned-carts` e `/api/jobs/ifood-events`; sem o agendamento, os módulos permanecem configurados, mas não automáticos.
25. Homologar o merchant e um pedido real no portal do iFood antes de mudar o canal de `homologating` para `connected`.
26. Validar pizza meio a meio, endereço dentro/fora do raio, promoção noturna, recuperação consentida e cashback após entrega com um restaurante de teste.

O número do WhatsApp e todas as mensagens são isolados por `company_id`; não existe sessão compartilhada entre restaurantes.
