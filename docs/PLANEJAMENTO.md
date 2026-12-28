# Aton --- Planejamento Técnico do Projeto

> **Produto:** Aton --- Distributed Energy Intelligence Platform\
> **Categoria:** EnergyTech / Software Engineering / Distributed
> Systems\
> **Objetivo do portfólio:** demonstrar capacidade de projetar,
> implementar, testar, operar e escalar uma plataforma distribuída
> orientada a eventos.\
> **Horizonte inicial:** aproximadamente 28 semanas (24 para a plataforma
> e o dashboard web, 4 para os aplicativos mobile e desktop)\
> **Escopo inicial:** simulação energética, telemetria, armazenamento
> temporal, previsão, otimização e observabilidade.\
> **Princípio:** construir um sistema tecnicamente consistente e
> mensurável, não apenas um dashboard com muitas tecnologias.

------------------------------------------------------------------------

## 1. Visão do projeto

O Aton será uma plataforma de gerenciamento inteligente de energia
para instalações que combinam:

-   Geração fotovoltaica.
-   Armazenamento em baterias.
-   Consumo energético.
-   Conexão com a rede elétrica.
-   Equipamentos de medição e controle.

A plataforma receberá telemetria de dispositivos reais ou simulados,
validará e processará eventos, manterá o estado das instalações,
analisará o histórico, produzirá previsões e calculará planos de
utilização da energia.

### 1.1 Problemas que o produto pretende resolver

1.  Visibilidade limitada sobre geração, consumo e armazenamento.
2.  Dificuldade de correlacionar dados de equipamentos em tempo real.
3.  Falta de previsões de geração solar e demanda.
4.  Decisões de carga e descarga de baterias baseadas em regras
    simplistas.
5.  Dificuldade de detectar anomalias e falhas.
6.  Falta de rastreabilidade das decisões e dos eventos processados.

### 1.2 Posicionamento técnico

O projeto será apresentado como uma plataforma de software intensiva em
dados, com foco em:

-   Distributed Systems.
-   Backend Engineering.
-   Event-driven Architecture.
-   Data-intensive Applications.
-   Reliability Engineering.
-   Performance Engineering.
-   Observability.
-   Optimization Systems.

O domínio energético fornece um problema realista e multidisciplinar. O
principal objeto de avaliação será a qualidade da engenharia de
software.

------------------------------------------------------------------------

## 2. Objetivos e critérios de sucesso

As metas abaixo são objetivos experimentais, não garantias de
desempenho. Cada resultado publicado deverá incluir hardware,
configuração, versão dos serviços, tamanho dos eventos, duração e
condições do teste.

  -----------------------------------------------------------------------
  Indicador                                                  Meta inicial
  ------------------------------ ----------------------------------------
  Dispositivos simulados                                           10.000

  Throughput de referência                               10.000 eventos/s

  Latência de ingestão                               p95 abaixo de 200 ms

  Disponibilidade-alvo de                                           99,9%
  demonstração                   

  Eventos duplicados               Efeitos de negócio aplicados uma única
                                                                      vez

  Recuperação                     Reprocessamento sem perda confirmada no
                                                          cenário testado

  Observabilidade                                     Trace ponta a ponta

  Reprodutibilidade                    Cenários com seeds determinísticas
  -----------------------------------------------------------------------

### 2.1 Definição de pronto

Uma funcionalidade só será considerada concluída quando tiver:

-   Implementação funcional.
-   Testes adequados ao risco.
-   Validação de entradas.
-   Tratamento de erros.
-   Logs úteis sem dados sensíveis.
-   Métricas relevantes, quando aplicável.
-   Documentação de uso e operação.
-   Evidência de funcionamento.
-   Revisão de segurança e impacto arquitetural, quando pertinente.

### 2.2 Não confundir metas com resultados

Não declarar que o sistema suporta 10.000 eventos/s, possui 99,9% de
disponibilidade ou não perde eventos sem testes que comprovem essas
afirmações. Registrar resultados reais, inclusive limitações e falhas.

------------------------------------------------------------------------

## 3. Escopo funcional

### 3.1 Gestão de organizações e instalações

-   Organizações e usuários.
-   Instalações energéticas (*Energy Sites*).
-   Equipamentos e seus tipos.
-   Configurações e limites operacionais.
-   Fuso horário por instalação.
-   Tarifas e períodos tarifários.
-   Histórico de alterações e auditoria.
-   Isolamento multi-tenant.

### 3.2 Monitoramento energético

-   Geração fotovoltaica instantânea e acumulada.
-   Consumo instantâneo e acumulado.
-   Energia importada e exportada da rede.
-   Estado de carga da bateria (SOC).
-   Estado de saúde da bateria (SOH).
-   Tensão, corrente e temperatura.
-   Potência de carga e descarga.
-   Qualidade, atualidade e origem das medições.
-   Histórico e agregações por intervalo.

### 3.3 Alertas e incidentes

-   Equipamento sem comunicação.
-   Temperatura fora dos limites configurados.
-   SOC fora dos limites operacionais.
-   Leituras inválidas ou improváveis.
-   Dados atrasados ou fora de ordem.
-   Falhas de processamento.
-   Severidade, estado, reconhecimento e resolução.
-   Histórico auditável.

### 3.4 Previsão e otimização

-   Previsão de geração solar.
-   Previsão de consumo.
-   Planejamento de carga e descarga.
-   Restrições físicas e operacionais.
-   Comparação entre estratégias.
-   Explicação das decisões.
-   Registro da versão do modelo, dados de entrada e resultado.

### 3.5 Aplicativos mobile e desktop

-   Mobile: visão geral da instalação, estado da bateria e alertas.
-   Desktop (Windows, Linux e macOS): dashboard operacional.
-   Ambos consomem a mesma API e as mesmas regras de autorização da
    plataforma web.
-   Desenvolvimento iniciado após a estabilização da plataforma web e dos
    contratos da API.

### 3.6 Simulação

-   Instalação solar virtual.
-   Bateria virtual.
-   Cargas e perfis de consumo.
-   Conexão com a rede.
-   Condições meteorológicas.
-   Falhas controladas.
-   Seeds reproduzíveis.
-   Cenários de 24 horas e períodos maiores.

------------------------------------------------------------------------

## 4. Fora do escopo inicial

Não implementar inicialmente:

-   Controle físico de inversores ou baterias.
-   Operação de infraestrutura elétrica real.
-   Comercialização ou trading real de energia.
-   Pagamentos e faturamento comercial.
-   Blockchain.
-   IA generativa sem necessidade concreta.
-   Multi-cloud.
-   Kubernetes antes de validar a execução local e os limites dos
    serviços.
-   Microsserviços separados sem justificativa de escala, isolamento ou
    ciclo de vida.

**Segurança:** o projeto inicial é uma plataforma de simulação e
decisão. Qualquer integração futura com equipamentos físicos exige
engenharia especializada, validação de segurança, intertravamentos
locais e mecanismos independentes de parada segura. Não utilizar este
projeto como sistema de proteção ou controle de instalações reais.

------------------------------------------------------------------------

## 5. Arquitetura de alto nível

### 5.1 Separação entre Control Plane e Data Plane

**Control Plane**

Responsável por usuários, organizações, permissões, instalações,
equipamentos, configurações, tarifas e políticas.

**Data Plane**

Responsável por receber telemetria, validar e processar eventos,
atualizar projeções, executar previsões, calcular planos e publicar
resultados.

A separação permite escalar o processamento de dados sem escalar
desnecessariamente toda a aplicação administrativa.

### 5.2 Fluxo principal

1.  O simulador produz uma medição.
2.  O dispositivo publica a mensagem via MQTT.
3.  O broker autentica e encaminha a mensagem.
4.  O serviço de ingestão valida e normaliza o evento.
5.  O evento é publicado no Redpanda.
6.  Consumers processam o evento.
7.  O estado atual e o histórico são persistidos.
8.  Serviços de previsão e otimização consomem dados apropriados.
9.  A API expõe dados e decisões.
10. O dashboard apresenta o estado da instalação.

### 5.3 Diagrama lógico

``` mermaid
flowchart TD
    A["Solar / Battery / Load Simulator"] --> B["EMQX MQTT"]
    B --> C["Telemetry Ingestion - Go"]
    C --> D["Redpanda"]
    D --> E["Telemetry Processor - Go"]
    E --> F["TimescaleDB"]
    E --> G["Energy State Projection"]
    G --> H["Energy API - TypeScript"]
    H --> I["Next.js Dashboard"]
    F --> J["Forecast Service - Python"]
    J --> K["Optimization Engine - Python"]
    K --> L["Energy Plan"]
    L --> H
    C -.-> M["OpenTelemetry"]
    E -.-> M
    H -.-> M
    J -.-> M
    K -.-> M
    M --> N["Prometheus / Grafana / Tempo"]
```

### 5.4 Estratégia arquitetural

Começar com poucos processos independentes e limites de domínio claros:

-   Backend modular para identidade, organizações, sites, assets e
    configuração.
-   Serviço Go para ingestão.
-   Serviço Go para processamento de telemetria.
-   Simulador Python.
-   Redpanda e EMQX como infraestrutura de mensageria.
-   Forecast e optimizer adicionados quando o fluxo de dados estiver
    estável.

Evitar criar uma rede de microsserviços antes de haver necessidade
demonstrável. A extração de um módulo para serviço independente deve ser
motivada por escala, isolamento, tecnologia, disponibilidade ou ciclo de
deploy.

------------------------------------------------------------------------

## 6. Stack tecnológica

  -----------------------------------------------------------------------
  Camada                  Tecnologia proposta     Uso
  ----------------------- ----------------------- -----------------------
  Monorepo                Turborepo               Orquestração do
                                                  workspace

  Frontend Web            Next.js, React,         Dashboard
                          TypeScript              

  Aplicativo mobile       React Native            Visão geral e alertas

  Aplicativo desktop      Tauri 2                 Dashboard para Windows,
                                                  Linux e macOS

  API e Control Plane     Node.js, TypeScript,    API e domínio
                          Fastify ou NestJS       

  Ingestão                Go                      Concorrência e I/O

  Processamento           Go                      Consumers e projeções

  Simulador               Python                  Modelos físicos
                                                  simplificados

  Mensageria IoT          EMQX, MQTT              Comunicação com
                                                  dispositivos

  Event streaming         Redpanda                Eventos, partitions e
                                                  consumer groups

  Banco transacional      PostgreSQL              Organizações, assets e
                                                  configurações

  Séries temporais        TimescaleDB             Telemetria e agregações

  Otimização              Python, Google OR-Tools Programação matemática

  Forecasting             Python, scikit-learn    Modelos preditivos

  Testes TS               Vitest                  Unitários e integração

  Testes Python           Pytest                  Unitários e integração

  Testes de carga         k6                      Performance

  Containers              Docker, Docker Compose  Ambiente reproduzível

  Orquestração futura     Kubernetes              Deploy distribuído

  Observabilidade         OpenTelemetry           Instrumentação

  Métricas                Prometheus              Métricas

  Dashboards              Grafana                 Visualização
                                                  operacional

  Tracing                 Grafana Tempo ou Jaeger Rastreamento
                                                  distribuído

  CI/CD                   GitHub Actions          Automação
  -----------------------------------------------------------------------

### 6.1 Regras para adoção de tecnologia

-   Usar uma tecnologia porque resolve um problema identificado.
-   Manter a quantidade de linguagens sob controle.
-   Evitar dependências sem manutenção ou sem justificativa.
-   Fixar versões e manter lockfiles.
-   Documentar trade-offs em ADRs.
-   Não incluir cache (Redis) nem object storage (S3) até haver
    necessidade medida. O estado atual dos equipamentos fica no
    PostgreSQL.
-   Não introduzir Kubernetes no desenvolvimento local inicial se Docker
    Compose for suficiente.
-   Não duplicar responsabilidade entre PostgreSQL e TimescaleDB sem
    necessidade: TimescaleDB é uma extensão/ecossistema PostgreSQL e a
    topologia de armazenamento deverá ser decidida e documentada.

------------------------------------------------------------------------

## 7. Estrutura proposta do repositório

``` text
aton/
├── apps/
│   ├── web/
│   ├── mobile/
│   ├── desktop/
│   └── api/
├── services/
│   ├── telemetry-ingestion/
│   ├── telemetry-processor/
│   ├── forecast/
│   ├── optimizer/
│   └── command/
├── apps-simulation/
│   └── simulator/
├── packages/
│   ├── contracts/
│   ├── typescript-sdk/
│   ├── config/
│   ├── observability/
│   └── testing/
├── infrastructure/
│   ├── docker/
│   ├── mqtt/
│   ├── streaming/
│   ├── databases/
│   ├── monitoring/
│   └── kubernetes/
├── tests/
│   ├── integration/
│   ├── e2e/
│   ├── performance/
│   └── chaos/
├── docs/
│   ├── architecture/
│   ├── decisions/
│   ├── domain/
│   ├── engineering/
│   ├── operations/
│   └── benchmarks/
├── docker-compose.yml
├── package.json
├── turbo.json
├── DESIGN.md
└── README.md
```

A estrutura é uma proposta inicial. Ajustar os diretórios conforme os
workspaces e ferramentas escolhidos. Evitar criar diretórios vazios ou
abstrações sem consumidores.

### 7.1 Convenções

-   TypeScript com `strict` habilitado.
-   Evitar `any`; preferir tipos explícitos e `unknown` com validação.
-   Indentação de quatro espaços; dois em JSON e YAML. Go usa tab, como
    exige o `gofmt`.
-   Aspas duplas sempre que a linguagem permitir.
-   Sem ponto e vírgula no TypeScript, salvo exigência de ferramenta.
-   Nomes de serviços e eventos em inglês.
-   Documentação de produto e engenharia em linguagem consistente.
-   Formatação e lint automatizados.
-   Commits pequenos e descritivos.
-   Segredos nunca versionados.
-   Não usar armazenamento local do navegador como fonte de verdade para
    estado central do produto.

------------------------------------------------------------------------

## 8. Domínio e modelo de dados

### 8.1 Entidades principais

-   `Organization`
-   `User`
-   `Membership`
-   `EnergySite`
-   `EnergyAsset`
-   `AssetConfiguration`
-   `EnergyTariff`
-   `TelemetryEvent`
-   `AssetState`
-   `EnergyPlan`
-   `EnergyDecision`
-   `Alert`
-   `Incident`
-   `MaintenanceEvent`
-   `AuditEvent`
-   `ModelVersion`
-   `ForecastRun`

### 8.2 Tipos de equipamento

-   `SOLAR_ARRAY`
-   `SOLAR_INVERTER`
-   `BATTERY_SYSTEM`
-   `SMART_METER`
-   `GRID_CONNECTION`
-   `ENERGY_LOAD`

### 8.3 Métricas e unidades

  Métrica             Unidade
  ------------------- ---------
  Potência ativa      kW
  Energia             kWh
  Tensão              V
  Corrente            A
  Frequência          Hz
  Temperatura         °C
  SOC                 \%
  SOH                 \%
  Irradiância         W/m²
  Energia acumulada   kWh

Não misturar potência (kW) com energia (kWh). Definir convenções de
sinal para importação/exportação, carga/descarga e potência líquida.
Armazenar timestamps em UTC e manter o fuso horário da instalação para
apresentação e regras tarifárias.

### 8.4 Exemplo de evento

``` json
{
  "event_id": "0194a8f1-0000-7000-8000-000000000001",
  "event_type": "telemetry.battery.reading",
  "schema_version": 1,
  "occurred_at": "2026-12-26T14:00:00Z",
  "ingested_at": "2026-12-26T14:00:01Z",
  "organization_id": "org_001",
  "site_id": "site_001",
  "asset_id": "battery_001",
  "sequence": 18291,
  "payload": {
    "soc_percent": 78.5,
    "soh_percent": 97.2,
    "voltage_v": 51.2,
    "current_a": 12.4,
    "temperature_c": 29.8,
    "power_kw": 0.635
  }
}
```

O exemplo é ilustrativo. Definir o contrato formal em JSON Schema,
Protobuf ou Avro, com validação automatizada e política de
compatibilidade.

### 8.5 Requisitos dos eventos

-   Identificador único.
-   Tipo de evento.
-   Versão do schema.
-   Horário de ocorrência.
-   Horário de ingestão.
-   Identificadores de organização, site e asset.
-   Sequência do dispositivo quando disponível.
-   Payload com unidade explícita ou documentada.
-   Metadados de origem e correlação.

### 8.6 Particionamento

Avaliar `asset_id` como chave de particionamento quando a ordenação por
equipamento for necessária. Documentar o impacto de hot partitions,
distribuição desigual e mudanças no número de partitions.

------------------------------------------------------------------------

## 9. Ingestão, streaming e consistência

### 9.1 Tópicos iniciais

Nomes ilustrativos:

-   `telemetry.raw`
-   `telemetry.validated`
-   `telemetry.rejected`
-   `energy.events`
-   `asset.state.updated`
-   `forecast.completed`
-   `optimization.plan.created`
-   `commands.requested`
-   `commands.results`
-   `dead-letter.telemetry`

Definir retenção, número de partitions, replication factor e políticas
de compactação de acordo com o ambiente. Não copiar valores de produção
sem dimensionamento.

### 9.2 Garantias e padrões

Adotar como base:

-   At-least-once delivery.
-   Consumers idempotentes.
-   Deduplicação por `event_id`.
-   Ordenação por asset quando necessária.
-   Transactional Outbox para publicação consistente a partir do banco
    transacional.
-   Retry com exponential backoff e jitter.
-   Dead Letter Queue para mensagens que não podem ser processadas.
-   Replay de eventos.
-   Checkpoints e confirmação de offsets após persistência bem-sucedida.

Não afirmar exactly-once de ponta a ponta. Explicar o limite de cada
garantia e como efeitos duplicados são impedidos.

### 9.3 Backpressure

Definir limites de filas, concorrência, timeouts e comportamento quando
consumidores ficam lentos. Monitorar consumer lag e evitar aceitar carga
ilimitada na memória.

### 9.4 Dados atrasados e fora de ordem

Diferenciar `occurred_at` de `ingested_at`. Definir janela de
tolerância, política de atualização de projeções, tratamento de leituras
antigas e detecção de relógios incorretos.

------------------------------------------------------------------------

## 10. Simulador energético

O simulador será a fonte inicial de dados e permitirá desenvolvimento
sem hardware físico.

### 10.1 Componentes

-   Modelo fotovoltaico simplificado.
-   Modelo de bateria.
-   Perfis de carga.
-   Medidor e conexão de rede.
-   Condições meteorológicas.
-   Falhas de comunicação.
-   Cenários de operação.

### 10.2 Modelo solar

Considerar, conforme o nível de fidelidade:

-   Irradiância.
-   Temperatura ambiente e do módulo.
-   Potência nominal.
-   Eficiência.
-   Orientação e inclinação como parâmetros.
-   Perdas do sistema.
-   Limites do inversor.

### 10.3 Modelo de bateria

Considerar:

-   Capacidade nominal em kWh.
-   SOC mínimo e máximo.
-   SOH.
-   Eficiência de carga e descarga.
-   Potência máxima de carga e descarga.
-   Temperatura.
-   Degradação simplificada.
-   Limites de segurança.

### 10.4 Cenários

-   Dia ensolarado.
-   Nebulosidade variável.
-   Alta temperatura.
-   Pico de consumo.
-   Falha da rede.
-   Bateria degradada.
-   Sensor com leituras inválidas.
-   Dispositivo desconectado.
-   Mensagens duplicadas.
-   Mensagens atrasadas e fora de ordem.

### 10.5 Reprodutibilidade

-   Seeds configuráveis.
-   Relógio simulado controlável.
-   Configuração versionada.
-   Cenários identificáveis.
-   Mesma entrada produzindo o mesmo resultado dentro das tolerâncias
    definidas.
-   Separação entre tempo de simulação e tempo real.

------------------------------------------------------------------------

## 11. Previsão e otimização

### 11.1 Forecasting

Prever:

-   Geração fotovoltaica.
-   Demanda energética.
-   Consumo líquido.
-   Intervalos de incerteza, quando viável.

Começar com baselines simples: persistência, média móvel e modelos
estatísticos. Só introduzir modelos mais complexos quando houver dados e
comparação que justifiquem.

Avaliar com métricas adequadas, como MAE, RMSE e MAPE quando o
denominador permitir. Documentar limitações de MAPE em valores próximos
de zero.

Registrar:

-   Versão do modelo.
-   Janela de treinamento.
-   Dados de entrada.
-   Horizonte da previsão.
-   Métricas de validação.
-   Timestamp de geração.
-   Incerteza ou intervalo, se disponível.

### 11.2 Otimização

Objetivo inicial: minimizar custo de energia ao longo de um horizonte,
respeitando restrições físicas e operacionais.

Variáveis possíveis:

-   Energia importada da rede.
-   Potência de carga.
-   Potência de descarga.
-   SOC por intervalo.
-   Energia exportada, se aplicável.

Restrições:

-   Balanço energético.
-   SOC mínimo e máximo.
-   Potência máxima de carga e descarga.
-   Eficiências.
-   Capacidade da bateria.
-   Exclusividade de carga e descarga simultâneas, quando o modelo
    exigir.
-   Limites da conexão.
-   Tarifas e regras configuradas.

Adicionar custo de degradação como aproximação documentada. Comparar com
uma estratégia baseline simples.

### 11.3 Equação simplificada de SOC

``` text
SOC[t+1] = SOC[t]
  + (efficiency_charge * charge_power[t] * delta_t / capacity)
  - (discharge_power[t] * delta_t / (efficiency_discharge * capacity))
```

A implementação deve manter unidades consistentes, limites e convenções
de sinal. Validar o modelo com casos de teste pequenos cuja solução seja
conhecida.

### 11.4 Saída do otimizador

Cada plano deve incluir:

-   Horizonte de validade.
-   Intervalos planejados.
-   Potência de carga/descarga.
-   Energia importada/exportada estimada.
-   Custo estimado.
-   Restrições ativas.
-   Versão do modelo.
-   Dados e previsões usados.
-   Motivo e explicação da decisão.
-   Estado: proposto, aprovado, expirado ou cancelado.

No escopo inicial, os planos são recomendações simuladas, não comandos
para equipamentos reais.

------------------------------------------------------------------------

## 12. Frontend e experiência operacional

### 12.1 Páginas

1.  Overview da instalação.
2.  Solar Generation.
3.  Battery Management.
4.  Energy Consumption.
5.  Grid Monitoring.
6.  Historical Analytics.
7.  Alerts & Incidents.
8.  Device Management.
9.  Energy Plans.
10. System Health.
11. Organization Settings.

### 12.2 Componentes principais

-   Seletor de organização e instalação.
-   Indicadores de potência e energia.
-   Fluxo de energia.
-   Estado de bateria.
-   Séries temporais.
-   Filtros de período.
-   Estado de comunicação dos dispositivos.
-   Alertas e incidentes.
-   Histórico de decisões.
-   Estado de atualização dos dados.

### 12.3 Requisitos de UX

-   Diferenciar dado atual, atrasado e indisponível.
-   Mostrar unidades em todos os indicadores relevantes.
-   Não representar dado ausente como zero.
-   Exibir timezone e período consultado.
-   Acessibilidade por teclado.
-   Estados de carregamento, erro e vazio.
-   Atualizações em tempo real sem polling excessivo.
-   Interface responsiva.
-   Evitar animações que prejudiquem leitura operacional.

------------------------------------------------------------------------

## 13. API e comunicação

### 13.1 API pública

Usar REST versionada, por exemplo `/api/v1`.

Recursos iniciais:

-   `/organizations`
-   `/sites`
-   `/assets`
-   `/telemetry`
-   `/energy/summary`
-   `/energy/forecasts`
-   `/energy/plans`
-   `/alerts`
-   `/incidents`
-   `/audit-events`

Definir paginação, filtros, ordenação, limites, códigos de erro,
idempotency keys onde aplicável e documentação OpenAPI.

### 13.2 Atualizações em tempo real

Escolher SSE ou WebSocket conforme a necessidade:

-   SSE para atualizações predominantemente servidor → cliente.
-   WebSocket quando comunicação bidirecional persistente for
    necessária.

Definir reconexão, autenticação, autorização por instalação, controle de
frequência e comportamento diante de clientes lentos.

### 13.3 SDK

Criar SDK TypeScript somente depois que os contratos da API estiverem
estáveis. Gerar tipos a partir do OpenAPI quando possível, evitando
manter contratos duplicados manualmente.

------------------------------------------------------------------------

## 14. Segurança

### 14.1 Identidade e autorização

-   Contas próprias, com access tokens assinados (ADR-017).
-   RBAC para papéis.
-   Autorização por organização e instalação.
-   Verificação de permissões no servidor.
-   Sessões e tokens com expiração e rotação adequadas.
-   Auditoria de operações sensíveis.

### 14.2 Segurança de dispositivos

-   Credenciais individuais por dispositivo.
-   TLS na comunicação.
-   ACLs de tópicos MQTT.
-   Rotação e revogação de credenciais.
-   Limites de publicação.
-   Validação de payload.
-   Identificação de dispositivos comprometidos ou anômalos.

### 14.3 Aplicação e infraestrutura

-   Secrets fora do repositório.
-   Menor privilégio.
-   Dependências verificadas e atualizadas.
-   Proteção contra abuso de API.
-   Validação de entrada.
-   Proteção contra acesso cruzado entre tenants.
-   Backups criptografados.
-   Logs sem tokens, senhas ou segredos.
-   Auditoria de mudanças de configuração.

### 14.4 Threat modeling

Criar um modelo de ameaças cobrindo:

-   Dispositivo falsificado.
-   Credenciais vazadas.
-   Publicação maliciosa em MQTT.
-   Acesso cruzado entre organizações.
-   Replay de mensagens.
-   Evento adulterado.
-   Exaustão de recursos.
-   Abuso de endpoints.
-   Exposição de dados operacionais.

------------------------------------------------------------------------

## 15. Observabilidade e operação

### 15.1 Logs

Logs estruturados com:

-   Timestamp.
-   Severity.
-   Service.
-   Environment.
-   Trace ID.
-   Correlation ID.
-   Event ID, quando aplicável.
-   Resultado da operação.

Não registrar dados sensíveis ou payloads completos indiscriminadamente.

### 15.2 Métricas

-   Events received/s.
-   Events processed/s.
-   Consumer lag.
-   Processing latency.
-   Failed messages.
-   Duplicate events.
-   DLQ count.
-   Database write latency.
-   API p50/p95/p99.
-   CPU e memória por serviço.
-   Conexões MQTT ativas.
-   Dispositivos sem comunicação.
-   Freshness dos dados.
-   Duração e falhas de forecasts e otimizações.

### 15.3 Tracing

Propagar trace context através dos limites HTTP, MQTT quando suportado,
produtores e consumers de streaming. Correlacionar o evento original com
o processamento e a atualização da projeção.

### 15.4 SLOs

Definir SLOs apenas para jornadas mensuráveis. Exemplos:

-   Percentual de eventos válidos processados dentro de uma janela.
-   Disponibilidade da API de leitura.
-   Frescor dos dados apresentados.
-   Sucesso de execução de planos.

Documentar janela de medição, exclusões, alertas e error budget. O
objetivo de 99,9% deve ser validado no ambiente e período definidos, não
inferido de um teste curto.

### 15.5 Runbooks

Criar procedimentos para:

-   Broker MQTT indisponível.
-   Redpanda indisponível.
-   Consumer lag elevado.
-   DLQ crescendo.
-   Banco indisponível.
-   Falha de migração.
-   Certificado de dispositivo expirado.
-   Backup e restauração.
-   Serviço de previsão indisponível.

------------------------------------------------------------------------

## 16. Testes e qualidade

### 16.1 Pirâmide de testes

**Unitários**

-   Regras de domínio.
-   Cálculos energéticos.
-   Validação de schemas.
-   Regras de autorização.
-   Funções de otimização.

**Integração**

-   Banco de dados.
-   MQTT.
-   Redpanda.
-   Consumers e producers.
-   Outbox.
-   Persistência e deduplicação.

**Contrato**

-   Compatibilidade entre produtores e consumidores.
-   Evolução de schemas.
-   Compatibilidade da API e SDK.

**End-to-end**

-   Criar instalação.
-   Registrar equipamento.
-   Simular telemetria.
-   Consultar histórico.
-   Gerar previsão.
-   Criar plano energético.

**Performance**

-   Ingestão.
-   Processamento.
-   Consultas temporais.
-   API.
-   Concorrência.

**Resiliência**

-   Reinicialização de serviços.
-   Indisponibilidade de dependências.
-   Mensagens duplicadas.
-   Mensagens fora de ordem.
-   Recuperação de consumers.

### 16.2 Testes de carga

Executar cenários com:

-   1.000 dispositivos.
-   5.000 dispositivos.
-   10.000 dispositivos.
-   Diferentes intervalos de publicação.
-   Payloads de tamanhos variados.
-   Picos de tráfego.
-   Consumers deliberadamente lentos.

Registrar:

-   Hardware.
-   Versões.
-   Configuração.
-   Número de produtores.
-   Tamanho do payload.
-   Taxa de publicação.
-   Duração.
-   Throughput.
-   p50, p95 e p99.
-   Erros.
-   CPU, memória e I/O.
-   Consumer lag.

### 16.3 Testes de caos

Começar com falhas controladas no ambiente local:

-   Parar um consumer.
-   Reiniciar o broker.
-   Bloquear acesso ao banco.
-   Introduzir latência.
-   Publicar mensagens inválidas.
-   Duplicar eventos.
-   Desordenar eventos.
-   Encerrar um serviço durante processamento.

Nunca executar testes destrutivos em ambientes ou sistemas sem
autorização.

------------------------------------------------------------------------

## 17. Infraestrutura e ambientes

### 17.1 Ambientes

-   `local`: desenvolvimento com Docker Compose.
-   `test`: integração e testes automatizados.
-   `staging`: validação de deploy e operação.
-   `production-demo`: demonstração pública com dados simulados.

### 17.2 Docker Compose inicial

Serviços de infraestrutura:

-   PostgreSQL/TimescaleDB.
-   Redpanda.
-   EMQX.
-   Prometheus.
-   Grafana.
-   Tempo ou Jaeger.

Aplicações podem ser iniciadas por comandos do workspace ou adicionadas
ao Compose conforme a necessidade.

### 17.3 Kubernetes

Introduzir somente após:

-   Containers estáveis.
-   Health checks.
-   Configuração externa.
-   Graceful shutdown.
-   Métricas e logs.
-   Limites de recursos.
-   Testes de recuperação.
-   Necessidade de demonstrar ou operar orquestração.

A configuração Kubernetes deverá incluir Deployments, Services,
ConfigMaps, Secrets gerenciados adequadamente, probes, requests/limits,
políticas de rede e estratégia de atualização.

### 17.4 Backup e recuperação

Definir:

-   RPO (perda de dados tolerável).
-   RTO (tempo de recuperação tolerável).
-   Frequência de backup.
-   Retenção.
-   Criptografia.
-   Testes periódicos de restauração.
-   Procedimentos documentados.

Um backup não é considerado confiável até que a restauração tenha sido
testada.

------------------------------------------------------------------------

## 18. CI/CD

### 18.1 Pull request

Pipeline sugerido:

1.  Instalar dependências com lockfile.
2.  Verificar formatação.
3.  Executar lint.
4.  Executar typecheck.
5.  Executar testes unitários.
6.  Executar testes de integração relevantes.
7.  Validar schemas e contratos.
8.  Construir aplicações e imagens.
9.  Verificar vulnerabilidades e dependências.
10. Publicar artefatos quando aplicável.

### 18.2 Deploy

-   Build reproduzível.
-   Imagens identificadas por commit.
-   Configuração separada do código.
-   Migrações controladas.
-   Health checks.
-   Rollback documentado.
-   Smoke tests pós-deploy.

### 18.3 Qualidade do repositório

-   Branch protection.
-   Pull requests.
-   CODEOWNERS quando houver colaboradores.
-   Dependabot ou ferramenta equivalente.
-   Secret scanning.
-   Commit checks obrigatórios.
-   Releases versionadas.

------------------------------------------------------------------------

## 19. Roadmap de 28 semanas

O cronograma é uma estimativa para desenvolvimento individual. Ajustar
conforme disponibilidade, complexidade encontrada e resultados dos
experimentos.

### Fase 1 --- Fundação e arquitetura (semanas 1--2)

**Atividades**

-   Criar repositório.
-   Configurar monorepo.
-   Definir convenções.
-   Criar Docker Compose.
-   Subir PostgreSQL, Redpanda e EMQX.
-   Configurar CI inicial.
-   Criar documentação arquitetural.
-   Registrar ADRs iniciais.

**Entrega:** ambiente local reproduzível e arquitetura documentada.

**Critério de aceite:** um comando inicia a infraestrutura e os health
checks confirmam os serviços essenciais.

### Fase 2 --- Simulação energética (semanas 3--5)

**Atividades**

-   Modelo solar.
-   Modelo de bateria.
-   Modelo de cargas.
-   Modelo de rede.
-   Cenários meteorológicos.
-   Cenários de falha.
-   Seeds determinísticas.
-   Publicação MQTT.

**Entrega:** instalação simulada de 24 horas gerando telemetria
coerente.

**Critério de aceite:** repetir o mesmo cenário com a mesma configuração
e obter resultados equivalentes dentro das tolerâncias.

### Fase 3 --- Ingestão e streaming (semanas 6--9)

**Atividades**

-   Contratos de eventos.
-   Autenticação MQTT.
-   Serviço de ingestão em Go.
-   Validação e normalização.
-   Publicação no Redpanda.
-   Particionamento.
-   Consumers.
-   Idempotência.
-   Retry e DLQ.
-   Métricas de pipeline.

**Entrega:** pipeline de telemetria funcional.

**Critério de aceite:** processar carga controlada e apresentar
throughput, latência, erros e consumer lag.

### Fase 4 --- Backend e persistência (semanas 10--12)

**Atividades**

-   Organizações.
-   Sites.
-   Assets.
-   API REST.
-   Histórico.
-   Projeção do estado atual.
-   Alertas.
-   Outbox.
-   Multi-tenancy.
-   Auditoria.

**Entrega:** API de gerenciamento e consulta energética.

**Critério de aceite:** testes comprovam isolamento entre organizações e
consistência dos dados.

### Fase 5 --- Dashboard (semanas 13--15)

**Atividades**

-   Overview.
-   Geração solar.
-   Baterias.
-   Consumo.
-   Rede.
-   Histórico.
-   Alertas.
-   Dispositivos.
-   System Health.
-   Atualizações em tempo real.

**Escopo decidido em 27/12/2026:** a Saúde do sistema mostra só se cada
serviço responde; latência e filas ficam para a Fase 7. Planos de energia
entram no menu na Fase 6.

**Entrega:** dashboard operacional conectado aos serviços.

**Critério de aceite:** indicadores exibem dados reais do simulador,
unidades e atualidade corretamente.

### Fase 6 --- Forecasting e otimização (semanas 16--18)

**Atividades**

-   Baselines de previsão.
-   Previsão solar.
-   Previsão de demanda.
-   Otimizador OR-Tools.
-   Restrições da bateria.
-   Tarifas.
-   Estratégia de referência.
-   Comparação de cenários.

**Entrega:** previsão e plano energético simulados.

**Critério de aceite:** plano respeita restrições e apresenta comparação
mensurável com a estratégia baseline.

### Fase 7 --- Confiabilidade e segurança (semanas 19--21)

**Atividades**

-   Tracing distribuído.
-   Dashboards operacionais.
-   Testes de falha.
-   Recuperação.
-   Rate limiting.
-   Autorização.
-   Threat modeling.
-   Backup e restauração.
-   Testes de segurança.

**Entrega:** relatório de confiabilidade e procedimentos operacionais.

**Critério de aceite:** cenários de falha documentados e resultados
reproduzíveis.

### Fase 8 --- Performance e apresentação (semanas 22--24)

**Atividades**

-   Testes k6.
-   Cenários com 10 mil dispositivos.
-   Perfilamento.
-   Escalabilidade horizontal.
-   Otimização de consultas.
-   Documentação.
-   Deploy de demonstração.
-   Vídeo técnico.
-   Relatórios de benchmark.

**Entrega:** projeto público, reproduzível e documentado.

**Critério de aceite:** qualquer pessoa consegue executar a demonstração
seguindo a documentação, e os resultados publicados podem ser
reproduzidos.

### Fase 9 --- Aplicativos mobile e desktop (semanas 25--28)

**Pré-requisito:** plataforma web e contratos da API estáveis.

**Atividades**

-   SDK TypeScript compartilhado, gerado a partir do OpenAPI.
-   Aplicativo mobile em React Native.
-   Aplicativo desktop para Windows, Linux e macOS.
-   Autenticação e armazenamento seguro de credenciais.
-   Builds automatizados por plataforma.

**Entrega:** aplicativos mobile e desktop conectados à demonstração.

**Critério de aceite:** os aplicativos exibem os mesmos dados da
plataforma web, com unidades e atualidade corretas, respeitando as
permissões do usuário.

------------------------------------------------------------------------

## 20. Sprint 01 --- Primeiros 14 dias

### Objetivo

Implementar o primeiro fluxo completo:

`Simulator → MQTT → Go Ingestion → Redpanda → Consumer → TimescaleDB`

### Backlog

-   [x] Criar repositório `aton`.
-   [x] Criar README inicial.
-   [x] Definir estrutura do monorepo.
-   [x] Configurar Turborepo e workspaces.
-   [x] Configurar lint, format e typecheck.
-   [x] Criar Docker Compose.
-   [x] Subir PostgreSQL/TimescaleDB.
-   [x] Subir Redpanda.
-   [x] Subir EMQX.
-   [x] Criar contrato inicial de telemetria.
-   [x] Validar payloads.
-   [x] Criar simulador solar mínimo.
-   [x] Criar simulador de bateria mínimo.
-   [x] Publicar medições via MQTT.
-   [x] Criar serviço de ingestão em Go.
-   [x] Validar e normalizar mensagens.
-   [x] Publicar eventos no Redpanda.
-   [x] Criar primeiro consumer.
-   [x] Persistir leituras no banco temporal.
-   [x] Criar testes de integração.
-   [x] Adicionar logs e métricas básicas.
-   [x] Documentar execução local.
-   [x] Criar ADRs iniciais.

### Definição de conclusão do Sprint 01

Uma medição gerada pelo simulador deve chegar ao banco de dados através
do fluxo MQTT e Redpanda. O fluxo deve ter testes automatizados,
identificador de evento, validação de schema e logs correlacionáveis.

------------------------------------------------------------------------

## 21. Documentação obrigatória

Criar e manter:

  Arquivo                Conteúdo
  ---------------------- ------------------------------------
  `README.md`            Visão geral e início rápido
  `PLANEJAMENTO.md`      Este planejamento
  `CONTRIBUTING.md`      Como contribuir
  `SYSTEM_DESIGN.md`     Arquitetura
  `DATA_FLOW.md`         Fluxo dos dados
  `EVENT_CONTRACTS.md`   Contratos de eventos
  `DATABASE_DESIGN.md`   Modelagem
  `RELIABILITY.md`       Consistência e tolerância a falhas
  `SECURITY.md`          Segurança
  `SCALABILITY.md`       Escalabilidade
  `RUNBOOK.md`           Operação e incidentes
  `BENCHMARKS.md`        Resultados de desempenho
  `THREAT_MODEL.md`      Modelo de ameaças

### ADRs iniciais

-   `ADR-001-event-driven-architecture.md`
-   `ADR-002-mqtt-device-communication.md`
-   `ADR-003-redpanda-event-streaming.md`
-   `ADR-004-time-series-storage.md`
-   `ADR-005-idempotent-event-processing.md`
-   `ADR-006-modular-control-plane.md`
-   `ADR-007-go-telemetry-ingestion.md`
-   `ADR-008-forecasting-and-optimization.md`

Cada ADR deve conter contexto, decisão, alternativas, consequências,
riscos e estado.

------------------------------------------------------------------------

## 22. Estratégia de apresentação para recrutadores

### 22.1 Repositório público

O repositório deve apresentar:

-   Descrição objetiva do problema.
-   Diagrama de arquitetura.
-   Instruções de execução.
-   Decisões arquiteturais.
-   Testes automatizados.
-   Benchmarks reproduzíveis.
-   Demonstração visual.
-   Limitações conhecidas.
-   Roadmap.
-   Licença apropriada.

### 22.2 Demonstrações principais

**Demo A --- Real-time infrastructure**

Mostrar dispositivos simulados publicando telemetria, pipeline
processando eventos e dashboard atualizando indicadores.

**Demo B --- Distributed systems under failure**

Interromper um consumer, demonstrar aumento do lag, restaurar o serviço
e verificar reprocessamento sem duplicação de efeitos.

**Demo C --- Intelligent energy optimization**

Comparar uma estratégia fixa com a estratégia otimizada, exibindo custo
estimado, SOC, energia importada e restrições.

### 22.3 Evidências técnicas

Publicar:

-   Relatórios de carga.
-   Gráficos de latência.
-   Throughput.
-   Consumer lag.
-   Consumo de CPU e memória.
-   Testes de recuperação.
-   Comparações de algoritmos.
-   ADRs.
-   Vídeo curto de arquitetura e demonstração.

Não usar métricas sem metodologia ou resultados inventados.

------------------------------------------------------------------------

## 23. Riscos e decisões pendentes

  -----------------------------------------------------------------------
  Risco                               Mitigação
  ----------------------------------- -----------------------------------
  Complexidade excessiva              Começar com poucos serviços

  Custo de infraestrutura             Desenvolver localmente e usar dados
                                      simulados

  Dados energéticos pouco realistas   Documentar hipóteses e validar
                                      unidades

  Otimização sem baseline             Implementar estratégia simples de
                                      comparação

  Metas de performance irreais        Medir e ajustar com benchmarks

  Dificuldade de operar muitos        Docker Compose e runbooks
  componentes                         

  Acoplamento entre serviços          Contratos versionados

  Perda ou duplicação de eventos      Idempotência, offsets e outbox

  Escopo crescer indefinidamente      Backlog priorizado e critérios de
                                      aceite

  Risco de controle físico            Manter simulação isolada no escopo
                                      inicial
  -----------------------------------------------------------------------

### Decisões que devem ser registradas antes da implementação correspondente

-   Uma ou duas instâncias PostgreSQL/TimescaleDB.
-   JSON Schema, Protobuf ou Avro.
-   Fastify ou NestJS.
-   SSE ou WebSocket.
-   Tecnologia do aplicativo desktop (Tauri ou Electron).
-   Estratégia de autenticação.
-   Política de retenção de telemetria.
-   Número de partitions e replication factor.
-   Política de deduplicação e janela de replay.
-   Baseline de previsão.
-   Formulação inicial do problema de otimização.
-   Infraestrutura de deploy público.

Não é necessário decidir todos esses itens no primeiro dia. Registrar a
decisão quando houver informação suficiente.

------------------------------------------------------------------------

## 24. Ordem de prioridade

Se o tempo ficar limitado, priorizar nesta ordem:

1.  Fluxo de telemetria ponta a ponta.
2.  Contratos e consistência de eventos.
3.  Modelo energético coerente.
4.  Persistência e consultas temporais.
5.  API e isolamento multi-tenant.
6.  Testes e observabilidade.
7.  Dashboard operacional.
8.  Previsão e otimização.
9.  Testes de carga e recuperação.
10. Deploy e apresentação.
11. Aplicativos mobile e desktop.

A plataforma deve funcionar de ponta a ponta antes de receber
funcionalidades avançadas.

------------------------------------------------------------------------

## 25. Checklist de lançamento da demonstração pública

### Produto

-   [ ] Instalação demonstrativa criada.
-   [ ] Equipamentos simulados funcionando.
-   [ ] Telemetria visível.
-   [ ] Histórico consultável.
-   [ ] Alertas demonstráveis.
-   [ ] Previsão disponível.
-   [ ] Plano de otimização disponível.

### Engenharia

-   [ ] CI aprovado.
-   [ ] Testes automatizados aprovados.
-   [ ] Contratos versionados.
-   [ ] Logs estruturados.
-   [ ] Métricas disponíveis.
-   [ ] Tracing funcionando.
-   [ ] Backups testados.
-   [ ] Recuperação documentada.
-   [ ] Benchmarks reproduzíveis.

### Segurança

-   [ ] Nenhum segredo no repositório.
-   [ ] Autorização validada.
-   [ ] Isolamento multi-tenant testado.
-   [ ] TLS configurado nos ambientes publicados.
-   [ ] Rate limiting habilitado.
-   [ ] Dados demonstrativos não sensíveis.
-   [ ] Limites da simulação claramente informados.

### Apresentação

-   [ ] README completo.
-   [ ] Diagrama atualizado.
-   [ ] ADRs publicados.
-   [ ] Vídeo de demonstração.
-   [ ] Benchmarks com metodologia.
-   [ ] Limitações documentadas.
-   [ ] Instruções de execução verificadas.

------------------------------------------------------------------------

## 26. Definição final de sucesso

O Aton estará pronto para ser apresentado como projeto avançado de
portfólio quando demonstrar, com evidências:

1.  Uma arquitetura distribuída com limites de responsabilidade claros.
2.  Um pipeline de telemetria funcional e testado.
3.  Tratamento correto de duplicação, atraso e falhas.
4.  Persistência e consulta de séries temporais.
5.  Segurança e isolamento entre organizações.
6.  Observabilidade ponta a ponta.
7.  Previsões e otimização com comparação contra baselines.
8.  Testes de carga e recuperação reproduzíveis.
9.  Documentação de decisões técnicas.
10. Uma demonstração pública que possa ser executada e avaliada por
    terceiros.

**Princípio norteador:** cada tecnologia deve existir por uma razão,
cada decisão importante deve ter justificativa e cada afirmação de
qualidade deve ter evidência.

O objetivo não é parecer uma Big Tech. É demonstrar práticas de
engenharia compatíveis com problemas que equipes de engenharia de alto
nível precisam resolver.
