# Simulação - ᴘᴛ

Como o simulador gera os dados, e o que ele simplifica. O objetivo é telemetria coerente para desenvolver e testar a plataforma, não precisão de engenharia.

## Instalação simulada

Quatro equipamentos medem a cada minuto: geração solar, bateria, consumo e conexão com a rede. Em todo instante vale, dentro da instalação:

```text
solar + rede = consumo + bateria
```

A rede é positiva importando, e a bateria, carregando. Uma leitura descreve o início do intervalo: a potência vale até a próxima leitura, e SOC e energia acumulada ainda não a incluem.

## Estratégia de referência

Autoconsumo: a bateria guarda a sobra solar e cobre a falta; a rede completa até os limites da conexão. Além deles, a geração excedente é cortada e o consumo sem fonte fica sem atendimento. Sem rede, os limites são zero e a instalação opera isolada. Esta é a estratégia com que os [planos de energia](../architecture/SYSTEM_DESIGN.md#planos-de-energia) são comparados.

## Modelos e hipóteses

| Modelo      | O que considera                                                   | O que simplifica                                                                         |
| ----------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Irradiância | Latitude, dia do ano, hora e nuvens que mudam aos poucos          | Plano horizontal, sem orientação nem inclinação; hora do relógio tratada como hora solar |
| Painéis     | Temperatura do módulo (NOCT), perdas fixas, limite do inversor    | Eficiência do inversor constante                                                         |
| Bateria     | Limites de SOC e potência, eficiências, SOH, desgaste por ciclo   | Tensão linear com o SOC; temperatura sem inércia; desgaste não depende de temperatura    |
| Consumo     | Perfil de 24 horas, variação gradual e picos                      | O mesmo perfil todos os dias da semana                                                   |
| Rede        | Limites de importação e exportação, tensão e frequência oscilando | Tensão não reage à potência; a queda e a volta são instantâneas                          |

O SOC é um percentual da capacidade atual, já reduzida pelo SOH. A equação está na seção 11.3 do [planejamento](../PLANEJAMENTO.md).

## Cenários

Ficam em `apps-simulation/simulator/scenarios`. Cada um usa a própria instalação, então podem rodar juntos sem misturar séries.

| Cenário              | O que acontece                                                               |
| -------------------- | ---------------------------------------------------------------------------- |
| `sunny-day`          | Dia de referência; os demais mudam só o necessário                           |
| `cloudy-day`         | Nebulosidade variável                                                        |
| `heat-wave`          | Até 42 °C: painéis rendem menos e o consumo sobe                             |
| `consumption-peak`   | 6 kW a mais entre 18h e 20h30                                                |
| `grid-outage`        | Sem rede das 10h às 13h e das 18h30 às 23h                                   |
| `degraded-battery`   | SOH de 62%, menos potência e eficiência                                      |
| `faulty-sensor`      | SOC de 178,5% por 2 horas; 30% das leituras solares negativas por 3 horas    |
| `offline-device`     | Bateria sem comunicação das 8h às 10h30; 5% das leituras de consumo perdidas |
| `unreliable-network` | 10% de duplicatas; 30% das mensagens com até 30 min de atraso, fora de ordem |

Um cenário novo declara `"extends"` e só o que muda. Objetos são combinados; listas são substituídas. Os horários em `events` contam horas desde o início.

| Evento            | Efeito                                         | Parâmetros próprios |
| ----------------- | ---------------------------------------------- | ------------------- |
| `grid_outage`     | Rede indisponível                              |                     |
| `load_peak`       | Consumo adicional                              | `extra_kw`          |
| `invalid_reading` | Sensor informa um valor fixo errado            | `field`, `value`    |
| `offline`         | Mensagens perdidas; fica um salto na sequência |                     |
| `duplicated`      | Mensagem enviada duas vezes                    |                     |
| `delayed`         | Mensagem enviada depois                        | `max_delay_seconds` |

Os quatro últimos são falhas do equipamento ou da conexão e aceitam `asset_id` e `probability`. Eles são aplicados depois da física: o mesmo cenário sem falhas mostra o que de fato ocorreu.

## Simulação contínua

`--live` recalcula a instalação desde o início do cenário, sem enviar o que é mais antigo que `--history-hours` (24 por padrão), e depois segue o relógio. SOC, desgaste e energia acumulada continuam de onde estavam, e o que já tinha sido enviado é reconhecido como reenvio.

Sem `--live` nem `--start`, a simulação começa à meia-noite do primeiro dia do mês anterior, no fuso da instalação. A plataforma apaga leituras com mais de 1 ano, então uma data fixa deixaria de funcionar. Repetir no mesmo mês é um reenvio; no mês seguinte, é outra série, em outro período. O `start` do cenário vale só para `--live`, que precisa dele fixo para continuar a mesma série.

Com `--history-hours` maior que uns 27 dias, `--live` pode alcançar o período de uma simulação comum e misturar as duas séries: use outra `--organization`. Com `--hours` maior que isso, informe também um `--start` mais antigo, porque a plataforma recusa leituras do futuro.

Se ficar parada por mais tempo que o histórico pedido, sobra um buraco na série; aumente `--history-hours` para cobri-lo. O recálculo de quase um ano levou 6 segundos, ou 40 em cenários com falhas de equipamento.

Os `events` contam a partir do início do cenário e normalmente já passaram. Para vê-los ao vivo, use `--start` com um horário recente, com fuso. Isso inicia outra série: use também outra `--organization`.

## Reprodutibilidade

A mesma configuração, com o mesmo início, gera as mesmas mensagens, inclusive os `event_id`. Cada modelo e cada falha tem o próprio gerador aleatório. Aumentar `--hours` continua a simulação anterior em vez de criar outra. Mudar qualquer outro parâmetro gera novos `event_id` e, portanto, novas leituras.
