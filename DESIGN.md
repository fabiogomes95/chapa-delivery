# Design do Chapa Delivery

A loja tem a cara da hamburgueria: fundo preto, letreiro prateado e dourado na ação. O painel usa a mesma identidade, com letras grandes para quem está na chapa.

Os valores ficam em `frontend/src/index.css`. Para outro cliente, trocam-se os tokens, não as classes.

## Cores

Tema único, escuro, de propósito: a marca é preta.

| Papel | Token | HEX | Uso |
| --- | --- | --- | --- |
| Fundo (60%) | `page` | `#0d0e11` | Página e interior dos campos |
| | `side` | `#08090b` | Menu lateral do painel |
| Superfície (30%) | `surface`, `surface-2` | `#17181d`, `#202127` | Cards e botões; sob o mouse |
| Linhas | `line` | `#2a2b31` | Anel fino que separa o card do fundo |
| Texto | `ink`, `ink-2`, `ink-3` | `#f3f2ef`, `#a7a9b0`, `#8d9098` | Conteúdo, apoio, placeholder |
| Marca | `metal` | `#e4e6ea` | Nome da loja, títulos, categoria ativa e botão "+" |
| Acento (10%) | `accent` | `#e0b252` | Só a ação principal, uma por tela |
| | `brand` | `#e0b252` | Preço, seleção, link e foco do campo |
| Estado | `ok` | `#4cc584` | Confirmado, loja aberta |
| | `danger` | `#f0506a` | Erro, cancelado e pedido atrasado |

Texto sobre cor usa o par `-ink` (`accent-ink`, `brand-ink`, `metal-ink`).

## Tipografia

- **Cinzel** (`font-display`): título da página, nome da loja e número do pedido. Em prata, como o letreiro.
- **Archivo**: todo o resto, 16 px no corpo.
- Classe `tabular` em preço, horário e número.

## Medidas

- Loja até `max-w-2xl` e acompanhamento até `max-w-xl`. Painel: formulários em `max-w-3xl`, cardápio e relatórios em `max-w-4xl`, histórico em `max-w-5xl`.
- Botão com 44 px e campo com 48 px de altura, no mínimo: é usado com o dedo. Cantos `rounded-2xl`.
- Sem sombra no card: no escuro, quem separa é o anel.

## Componentes

- `components/ui.tsx`: `Button` (`primary`, `brand`, `ghost`, `danger`, `quiet`), `Field`, `Input`, `Toggle`, `Segmented`, `Card`, `Sheet`, `Stepper`.
- Pedido novo pulsa 4 vezes e para. Com `prefers-reduced-motion`, nada se move.

## Texto

Frases curtas, voz ativa e botões que dizem o que fazem.

## A corrigir

O painel ainda usa `alert()`, `confirm()` e `prompt()` nativos em quadro, cardápio, cupons, bairros, equipe, impressão e ao fechar a loja. Trocar por `Sheet` ao mexer em cada tela.
