# FoodControl V2 — checklist de liberação

Data: 23/10/2026

Ambiente: clone limpo e isolado do projeto Lovable
Escopo: jornada do aluno, assinante, restaurante, cliente final e controles do SuperAdmin

Clone final de QA: `foodcontrol-qa-final-20261023.lovable.app`
Projeto isolado: `da9a8624-f7b2-4df4-9523-4fae76121eb1`

## Aprovado no clone limpo

- [x] Remix/clonagem sem dados do restaurante original.
- [x] Cadastro de uma conta nova e onboarding do primeiro restaurante.
- [x] Isolamento da área do assinante e do login do SuperAdmin.
- [x] Identidade do restaurante: nome, CNPJ, telefone, e-mail, WhatsApp, endereço, logo e cores.
- [x] Link público e QR Code do cardápio.
- [x] Cadastro e edição de categorias, produtos, foto real, custo, preço, SKU e estoque mínimo.
- [x] Fallback visual para foto indisponível.
- [x] Adicionais e grupos obrigatórios de personalização.
- [x] Pizza meio a meio com cobrança pelo sabor de maior valor.
- [x] Combo publicado com preço próprio.
- [x] Cupom percentual com pedido mínimo e limite de uso.
- [x] Promoção programada por dia e horário.
- [x] Entrega por bairro e por raio, com taxa, pedido mínimo e prazo próprios.
- [x] Cadastro, despacho e liberação automática de motoboy após a entrega.
- [x] Pedido público completo com personalizações, cupom, endereço e pagamento na entrega.
- [x] Cálculo conferido: produtos, adicionais, maior sabor, desconto, entrega e total.
- [x] Kanban Novo → Em preparo → Pronto → Em entrega → Entregue.
- [x] Tela pública de acompanhamento atualizada até a entrega.
- [x] Pesquisa pós-entrega, nota e comentário.
- [x] Salão: mesa, comanda, cliente, atendente, número de pessoas, cozinha, fechamento e limpeza.
- [x] Caixa: abertura, suprimento, sangria, saldo esperado, fechamento e divergência zero.
- [x] Financeiro: receita, conta a pagar, baixa, saldo e margem.
- [x] Clientes: histórico do cliente de delivery e consumo acumulado.
- [x] Dashboard, vendas por período, margem, CMV, canais, produtos, horários e clientes.
- [x] Relatórios de satisfação e Crescimento com dados reais do restaurante.
- [x] Equipe e matriz de cargos sem criação de usuários fictícios.
- [x] WhatsApp em estado desconectado seguro, mensagens por etapa e opções de automação.
- [x] iFood em modo de homologação, sem afirmar uma conexão inexistente.
- [x] Configuração de canais, meios de pagamento, experiência e consumo por pedidos.
- [x] Console sem erro de aplicação durante as jornadas executadas.
- [x] Varredura autenticada das 18 telas do assinante sem erro ou alerta no console.
- [x] Pedido de delivery criado, rastreado, avançado e cancelado com reposição do estoque.
- [x] Pedido de salão criado, pago e concluído, com mesa liberada após limpeza.
- [x] Oferta por produto e cupom aplicados no cardápio público com recálculo do carrinho.
- [x] Caixa aberto, suprimento lançado e fechamento com divergência zero.

## Problemas encontrados e corrigidos neste pacote

- [x] Baixa atômica do estoque em pedidos de qualquer canal.
- [x] Reposição do estoque uma única vez quando o pedido é cancelado.
- [x] Movimentação de estoque auditável para venda e cancelamento.
- [x] Clientes informados no salão ou balcão passam a alimentar o mesmo CRM do delivery.
- [x] Datas financeiras deixam de recuar um dia por conversão UTC.
- [x] Status e meios de pagamento deixam de exibir chaves técnicas na interface.
- [x] Mensagens do WhatsApp podem ser preparadas antes da conexão do QR Code.
- [x] Horários explicam formato, dia fechado e regra de funcionamento 24 horas.
- [x] Diálogos ganham descrição acessível e deixam de gerar alertas no console.
- [x] Dashboard ignora pedidos cancelados em faturamento, ticket, produto e canal.
- [x] Cancelamento deixa de inflar recorrência e valor vitalício do cliente no CRM.
- [x] Configuração de mensagens do WhatsApp persiste mesmo antes da primeira conexão por QR Code.

## Verificações automatizadas

- [x] ESLint do escopo FoodControl.
- [x] ESLint da configuração de ambiente de remix.
- [x] TypeScript sem erros.
- [x] Testes unitários e guardas estáticas do FoodControl.
- [x] Teste de integração de status, cupom, checkout e satisfação.
- [x] Build de produção.
- [ ] Reconstrução do banco descartável e testes pgTAP no CI do pull request.
- [ ] Verificação servida depois do merge e publicação.
- [x] Pedido isolado no clone para provar baixa e reposição reais do estoque.

## Dependências externas — não bloqueiam esta liberação

- [ ] Conexão real Evolution/Meta por QR Code e prova de envio, entrega e leitura no WhatsApp.
- [ ] Homologação OAuth, webhook e pedido real do iFood.
- [ ] Pagamento on-line, fiscal, PDV e integrações logísticas, mantidos para a fase posterior.
- [ ] Piloto de turno completo em um restaurante real.

Esses itens exigem credenciais e/ou operação externa real. As telas, permissões, contratos e estados seguros foram revisados sem gravar segredos no cliente.
