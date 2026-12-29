# ADR-008: Previsão e otimização

## Contexto

A bateria hoje segue o autoconsumo, sem olhar a tarifa nem o que vem pela frente. A Fase 6 pede previsões de geração e consumo e um plano de uso da bateria, comparado com uma estratégia de referência. Temos leituras, agregados por hora e tarifas; não temos previsão do tempo. O planejamento previa dois serviços, um de previsão e um de otimização.

## Decisão

**Serviço**

- Um único serviço em Python, `energy-planner`, faz as duas coisas em sequência. Ele lê e grava no banco com um papel próprio, `aton_planner`, e não consome o Redpanda.
- A cada hora, ele calcula um plano de 24 horas para cada instalação que tenha tarifa, leituras de geração e de consumo e bateria e rede com os limites cadastrados. Quando falta algo, ele grava o motivo, e a tela mostra o que completar.
- As fontes seguem a regra da Visão geral: inversores antes dos painéis, conexão à rede antes do medidor.

**Previsão**

- Referência: persistência, ou seja, o mesmo valor da mesma hora de ontem.
- Modelo: média da mesma hora local nos últimos 7 dias. São necessários 3 dias completos; antes disso, vale a referência, a partir de 1 dia.
- A cada execução, os dois são testados nos dias anteriores, sem ver o futuro. É usado o de menor erro absoluto médio (MAE), para geração e consumo em separado. MAE e RMSE ficam gravados; o MAPE não é usado, porque a geração é zero à noite.
- A faixa de incerteza vai do percentil 10 ao 90 dos erros desse teste, na mesma hora e nas vizinhas. Com os erros do dia inteiro, a noite teria incerteza de geração.

**Otimização**

- Minimiza o custo em 96 intervalos de 15 minutos: compra menos venda, mais o desgaste da bateria, se cadastrado. Quando a tarifa muda no meio de um intervalo, vale o preço médio dele.
- Respeita o balanço de energia, SOC, potências, eficiências e limites da conexão. Variáveis binárias impedem carregar e descarregar, ou comprar e vender, ao mesmo tempo.
- Usa OR-Tools com o solver SCIP, com limite de tempo. Sem solução ótima, não há plano.
- A energia que sobra na bateria no fim vale o menor preço de compra do período, descontada a eficiência. Sem isso, o plano sempre a esvaziaria.
- A comparação é com o autoconsumo do simulador, com a mesma previsão, os mesmos limites e o mesmo valor para a energia que sobra.

**Plano**

- É gravado com versão do modelo, dados usados, previsões, custos, restrições ativas e motivo de cada intervalo.
- Nasce proposto. `owner`, `admin` e `operator` podem aprovar ou cancelar, e isso vai para a auditoria. Um plano novo expira o proposto anterior; o aprovado vale até o fim do horizonte, e só pode haver um em vigor por instalação.
- **Aprovar não envia comando nenhum.** O plano é uma recomendação simulada.

**Cadastro**

- A bateria ganha eficiência de carga, eficiência de descarga e custo de desgaste por kWh, todos opcionais. Sem as eficiências, o plano assume 95% e avisa. Sem o custo, o desgaste é zero. O desgaste é cobrado por kWh descarregado.

## Escolhas da implementação

- Só instalações com uma bateria são planejadas. Com mais de uma, a tela avisa.
- Uma bateria sem leitura em dia ou fora dos limites de SOC não recebe plano: o ponto de partida seria falso ou já violaria uma restrição.
- Entre planos de mesmo custo, vale o que usa menos a bateria e age antes. Sem isso, o solver escolheria um qualquer, difícil de explicar.
- Sem plano, a análise se repete a cada 5 minutos, para quem está completando o cadastro não esperar uma hora.
- Planos sem decisão são apagados depois de 30 dias. Os decididos ficam.

## Protótipo

Medido em 2026-12-28 com o simulador, em 21 dias dos cenários `sunny-day` e `cloudy-day`, com leituras a cada 5 minutos. O erro é a média dos 7 últimos dias:

| MAE, em kW       | Persistência | Média de 7 dias | Média de 14 dias |
| ---------------- | -----------: | --------------: | ---------------: |
| Geração, sol     |        0,025 |           0,020 |            0,022 |
| Geração, nublado |        0,195 |           0,165 |            0,161 |
| Consumo, sol     |        0,131 |           0,098 |            0,097 |
| Consumo, nublado |        0,146 |           0,106 |            0,102 |

Em 4 dias de cada cenário, com compra a R$ 0,75 (R$ 1,20 das 18h às 21h) e venda a R$ 0,40, o plano economizou em média R$ 0,30 por dia com sol e R$ 0,49 com nuvens. Cada um levou até 0,13 s. **Esse ganho é um teto:** o protótipo conhecia a geração e o consumo reais, e o serviço só terá a previsão.

## Alternativas

- **Dois serviços:** o planejamento os separa, mas eles rodam juntos, na mesma linguagem, e a separação exigiria um contrato a mais. Dá para extrair depois.
- **scikit-learn ou outro modelo treinado:** sem previsão do tempo e com um consumo simulado que se repete todo dia, não há o que aprender além da média por hora.
- **Programação linear pura:** deu o mesmo resultado no protótipo, mas só vale enquanto comprar custar mais que vender. Fica como conferência nos testes.
- **Solver HiGHS:** o protótipo não terminou no prazo com ele; a causa não foi investigada.
- **Previsão do tempo externa:** melhoraria a geração, mas o tempo do simulador não é o real.

## Consequências

Cada tela de plano consegue explicar de onde veio o número. O OR-Tools traz numpy e pandas, e a imagem deste serviço será bem maior que as outras. Um tipo de previsão novo exige migração.

## Riscos

- Os dados são simulados e regulares: o erro em uma instalação real será maior.
- O custo do plano é estimado com a previsão. O custo realizado ainda não é comparado.
- Um dia fora do padrão, como um pico de consumo ou uma queda da rede, não é previsto.
- Feriados e bandeiras tarifárias continuam fora, como nas tarifas.
