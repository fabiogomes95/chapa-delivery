# Mudanças

O que mudou em cada versão, da mais nova para a mais antiga.

## [Não publicado]

### Alterado
- **Painel:** as confirmações, a troca de senha e os avisos de erro aparecem em janelas do próprio painel, e não mais do navegador.
- Bibliotecas com falhas conhecidas foram atualizadas ou trocadas.
- Em produção, o sistema não sobe com a chave de exemplo do `.env`.

### Corrigido
- Um pedido novo não tira mais o cursor do campo enquanto você digita o motivo de um cancelamento.
- Quando não dá para remover um item, uma categoria ou um bairro, o painel agora mostra o motivo.
- O pedido novo toca o aviso mesmo se a conexão ao vivo cair, e ela volta sozinha depois de uma queda do banco ou do servidor.
- Vários painéis abertos ao mesmo tempo não esgotam mais as conexões do banco.
- Ficar sem internet não tira mais a equipe do painel.
- Salvar as configurações não reabre mais uma loja que foi fechada pelo menu.
- O mesmo Pix confirmado por dois caminhos ao mesmo tempo não gera mais erro. Se a consulta ao Mercado Pago falhar, o aviso de pagamento é reenviado.
- Dois primeiros pedidos do mesmo telefone ao mesmo tempo não derrubam mais um deles.
- Nome só com espaços é recusado; antes, o acompanhamento do pedido parava de abrir.
- O troco aceita vírgula na conferência, a opção escolhida em grupo opcional pode ser desmarcada, e o envio espera o total atualizado da sacola.
- Pedido cancelado não pode mais ser marcado como pago.
- Buscar um telefone completo no histórico não dá mais erro, e a comanda reimpressa traz o nome da loja.

## [0.1.0] - 2026-11-05

Primeira versão numerada.

### Adicionado
- **Loja:** cardápio por categoria, escolhas por item, sacola e pedido para entrega ou retirada.
- **Pagamento:** Pix na hora, Pix na entrega, cartão ou dinheiro com troco. A loja também funciona sem Pix na hora.
- **Acompanhamento** do pedido em tempo real, com botão de WhatsApp.
- **Painel:** quadro de pedidos com alerta sonoro, comanda impressa, cardápio, bairros e taxas, equipe, histórico e relatórios.
- **Cupons** de desconto, com validade, limite e pedido mínimo.
- Horário automático da loja, inclusive depois da meia-noite.
- Identidade visual e cardápio da BPM Burger.
