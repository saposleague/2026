// index.js
import { app } from './firebase-config.js'; // Importa o app do arquivo de configuração
import { getFirestore, collection, onSnapshot, doc, getDoc, getDocs } from "https://www.gstatic.com/firebasejs/11.8.1/firebase-firestore.js";
import { escapeHtml, safeHttpUrl } from './security-utils.js';
import { filtrarTimesPorFase } from './competition-config.js';

const db = getFirestore(app);

// SISTEMA DE FASES
let faseAtual = 'fase1'; // 'fase1', 'fase2', 'final'
let campeoes = {
  fase1: null,
  fase2: null
};

let rodadas = [];
let rodadaAtual = 0;
let times = [];
const tabelaContainer = document.querySelector("#tabela tbody");

// Variáveis para armazenar as funções de "unsubscribe" dos listeners
let unsubscribeTimes = null;
let unsubscribeRodadas = null;

// NAVEGAÇÃO DE FASES
window.faseAnterior = function() {
  console.log("Fase anterior clicada. Fase atual:", faseAtual);
  if (faseAtual === 'fase2') {
    faseAtual = 'fase1';
    carregarFase();
  } else if (faseAtual === 'final') {
    faseAtual = 'fase2';
    carregarFase();
  }
}

window.proximaFase = function() {
  console.log("Próxima fase clicada. Fase atual:", faseAtual);
  if (faseAtual === 'fase1') {
    faseAtual = 'fase2';
    carregarFase();
  } else if (faseAtual === 'fase2') {
    faseAtual = 'final';
    carregarFase();
  }
}

// NAVEGAÇÃO DE RODADAS
window.anteriorRodada = function() {
  console.log("anteriorRodada clicado. Rodada atual:", rodadaAtual);
  if (rodadaAtual > 0) {
    rodadaAtual--;
    mostrarRodada();
  }
}

window.proximaRodada = function() {
  console.log("proximaRodada clicado. Rodada atual:", rodadaAtual);
  if (rodadaAtual < rodadas.length - 1) {
    rodadaAtual++;
    mostrarRodada();
  }
}

// --- CARREGAR CAMPEÕES ---
async function carregarCampeoes() {
  try {
    const docRef = doc(db, "configuracoes", "campeoes");
    const docSnap = await getDoc(docRef);
    
    if (docSnap.exists()) {
      campeoes = docSnap.data();
      console.log("Campeões carregados:", campeoes);
    }
  } catch (error) {
    console.error("Erro ao carregar campeões:", error);
  }
}

// --- CARREGAR FASE ---
async function carregarFase() {
  console.log("Carregando fase:", faseAtual);
  
  // Atualiza o título da fase
  atualizarTituloFase();
  
  // Carrega os dados da fase
  await carregarRodadasEmTempoReal();
  
  // Se for a final, mostra visualização especial
  if (faseAtual === 'final') {
    console.log("Chamando mostrarFinal()...");
    mostrarFinal();
  } else {
    console.log("Chamando mostrarRodada()...");
  }
}

// --- ATUALIZAR TÍTULO DA FASE ---
function atualizarTituloFase() {
  const tituloFase = document.getElementById('titulo-fase');
  if (!tituloFase) return;
  
  let titulo = '';
  switch(faseAtual) {
    case 'fase1':
      titulo = 'PRIMEIRA FASE';
      break;
    case 'fase2':
      titulo = 'SEGUNDA FASE';
      break;
    case 'final':
      titulo = 'FINAL';
      break;
  }
  
  tituloFase.textContent = titulo;
  
  // Atualiza visibilidade dos botões de navegação de fase
  const btnAnteriorFase = document.getElementById('btn-fase-anterior');
  const btnProximaFase = document.getElementById('btn-fase-proxima');
  
  if (btnAnteriorFase) {
    btnAnteriorFase.style.visibility = faseAtual === 'fase1' ? 'hidden' : 'visible';
  }
  
  if (btnProximaFase) {
    btnProximaFase.style.visibility = faseAtual === 'final' ? 'hidden' : 'visible';
  }
  
  // Atualiza layout do container
  const container = document.querySelector('.container');
  const tabelaDiv = document.querySelector('.tabela');
  const jogosDiv = document.querySelector('.jogos');
  const rodadaHeader = document.querySelector('.rodada-header');
  const faseNav = document.querySelector('.fase-navigation');
  
  if (faseAtual === 'final') {
    // Layout da final
    container.classList.add('final-layout');
    if (tabelaDiv) tabelaDiv.style.display = 'none';
    if (jogosDiv) {
      jogosDiv.style.flex = '1';
      jogosDiv.style.maxWidth = '800px';
      jogosDiv.style.margin = '0 auto';
    }
    if (rodadaHeader) rodadaHeader.style.display = 'none';
  } else {
    // Layout normal (fases 1 e 2)
    container.classList.remove('final-layout');
    if (tabelaDiv) tabelaDiv.style.display = 'block';
    if (jogosDiv) {
      jogosDiv.style.flex = '1';
      jogosDiv.style.maxWidth = 'none';
      jogosDiv.style.margin = '0';
    }
    if (rodadaHeader) rodadaHeader.style.display = 'flex';
  }
}

// --- FUNÇÃO DE CARREGAMENTO DE TIMES EM TEMPO REAL ---
async function carregarTimesEmTempoReal() {
  console.log("Configurando listener para times...");
  // Cancela o listener anterior se existir
  if (unsubscribeTimes) {
    unsubscribeTimes();
  }

  // Configura o novo listener
  unsubscribeTimes = onSnapshot(collection(db, "times"), (snapshot) => {
    times = snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        nome: data.nome,
        iconeURL: data.iconeURL,
        fases: data.fases
      };
    });
    console.log("Times atualizados (tempo real):", times.length);
    // Após atualizar os times, recarrega as rodadas para garantir a consistência
    // e recalcula a tabela (se já houver rodadas carregadas)
    if (faseAtual === 'final') {
      mostrarFinal();
    } else if (rodadas.length > 0) {
      atualizarTabela();
      mostrarRodada(); // Re-renderiza a rodada atual com os novos dados de times
    }
  }, (error) => {
    console.error("Erro ao carregar times em tempo real:", error);
    _mostrarErroConexao();
  });
}

function jogoEstaPendente(jogo) {
  return jogo.golsA === undefined || jogo.golsA === null ||
         jogo.golsB === undefined || jogo.golsB === null;
}

function obterTimestampDoJogo(jogo) {
  if (typeof jogo.data !== 'string') return null;

  const partesData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jogo.data.trim());
  if (!partesData) return null;

  const ano = Number(partesData[1]);
  const mes = Number(partesData[2]);
  const dia = Number(partesData[3]);
  const partesHora = /^(\d{2}):(\d{2})$/.exec(jogo.hora || '');
  const hora = partesHora ? Number(partesHora[1]) : 0;
  const minuto = partesHora ? Number(partesHora[2]) : 0;
  const timestamp = Date.UTC(ano, mes - 1, dia, hora, minuto);
  const dataValidada = new Date(timestamp);

  if (dataValidada.getUTCFullYear() !== ano ||
      dataValidada.getUTCMonth() !== mes - 1 ||
      dataValidada.getUTCDate() !== dia ||
      hora > 23 || minuto > 59) {
    return null;
  }

  return timestamp;
}

function determinarRodadaInicial(listaRodadas) {
  if (listaRodadas.length === 0) return -1;

  const agora = new Date();
  const inicioHoje = Date.UTC(
    agora.getFullYear(),
    agora.getMonth(),
    agora.getDate()
  );

  let proximaAgendada = null;
  let pendenteAtrasadaMaisRecente = null;
  let primeiraPendente = -1;

  listaRodadas.forEach((rodada, indiceRodada) => {
    (rodada.jogos || []).forEach(jogo => {
      if (!jogoEstaPendente(jogo)) return;

      if (primeiraPendente === -1) primeiraPendente = indiceRodada;

      const timestamp = obterTimestampDoJogo(jogo);
      if (timestamp === null) return;

      if (timestamp >= inicioHoje) {
        if (!proximaAgendada || timestamp < proximaAgendada.timestamp) {
          proximaAgendada = { indiceRodada, timestamp };
        }
      } else if (!pendenteAtrasadaMaisRecente ||
                 timestamp > pendenteAtrasadaMaisRecente.timestamp) {
        pendenteAtrasadaMaisRecente = { indiceRodada, timestamp };
      }
    });
  });

  if (proximaAgendada) return proximaAgendada.indiceRodada;
  if (pendenteAtrasadaMaisRecente) return pendenteAtrasadaMaisRecente.indiceRodada;
  if (primeiraPendente !== -1) return primeiraPendente;

  return listaRodadas.length - 1;
}

// --- FUNÇÃO DE CARREGAMENTO DE RODADAS EM TEMPO REAL ---
async function carregarRodadasEmTempoReal() {
  console.log("Configurando listener para rodadas da", faseAtual);
  // Cancela o listener anterior se existir
  if (unsubscribeRodadas) {
    unsubscribeRodadas();
  }

  // Define a coleção baseada na fase
  const colecaoRodadas = faseAtual === 'fase1' ? 'rodadas2026_fase1' : 
                         faseAtual === 'fase2' ? 'rodadas2026_fase2' : 
                         'rodadas2026_final';

  // Configura o novo listener
  unsubscribeRodadas = onSnapshot(collection(db, colecaoRodadas), (snapshot) => {
    rodadas = snapshot.docs.map(doc => ({
      numero: parseInt(doc.id.replace("rodada", "")),
      jogos: doc.data().jogos
    })).sort((a, b) => a.numero - b.numero);
    console.log("Rodadas atualizadas (tempo real):", rodadas.length);

    // A rodada inicial segue o calendário real, não a numeração.
    // Assim, uma rodada antecipada aparece primeiro quando contém o próximo jogo pendente.
    rodadaAtual = determinarRodadaInicial(rodadas);

    atualizarTabela();
    
    // Só chama mostrarRodada se NÃO estiver na final
    if (faseAtual !== 'final') {
      mostrarRodada();
    } else {
      mostrarFinal();
    }
  }, (error) => {
    console.error("Erro ao carregar rodadas em tempo real:", error);
    _mostrarErroConexao();
  });
}

function inicializarTabela() {
  let tabela = {};
  filtrarTimesPorFase(times, faseAtual).forEach(time => {
    tabela[time.id] = {
      nome: time.nome,
      iconeURL: time.iconeURL,
      PTS: 0, J: 0, V: 0, E: 0, D: 0, GP: 0, GC: 0
    };
  });
  return tabela;
}

function atualizarTabela() {
  console.log("Atualizando tabela...");
  let tabelaCalculada = inicializarTabela();
  rodadas.forEach(rod => {
    rod.jogos.forEach(jogo => {
      if (jogo.golsA !== undefined && jogo.golsA !== null &&
          jogo.golsB !== undefined && jogo.golsB !== null) {

        const golsA = parseInt(jogo.golsA);
        const golsB = parseInt(jogo.golsB);

        if (!isNaN(golsA) && !isNaN(golsB)) {
          const timeA = tabelaCalculada[jogo.timeA];
          const timeB = tabelaCalculada[jogo.timeB];

          if (!timeA || !timeB) {
              console.warn(`Time não encontrado para jogo: ${jogo.timeA} ou ${jogo.timeB}`);
              return;
          }

          timeA.J++; timeB.J++;
          timeA.GP += golsA;
          timeA.GC += golsB;
          timeB.GP += golsB;
          timeB.GC += golsA;

          if (golsA > golsB) {
            timeA.V++; timeB.D++; timeA.PTS += 3;
          } else if (golsA < golsB) {
            timeB.V++; timeA.D++; timeB.PTS += 3;
          } else {
            timeA.E++; timeB.E++; timeA.PTS += 1; timeB.PTS += 1;
          }
        } else {
            console.warn(`Gols inválidos (não numéricos) para jogo: ${jogo.timeA} x ${jogo.timeB}. Não computado na tabela.`);
        }
      }
    });
  });
  renderizarTabela(tabelaCalculada);
  console.log("Tabela atualizada.");
}

function renderizarTabela(tabelaData) {
  console.log("Renderizando tabela...");
  const lista = Object.values(tabelaData);
  lista.forEach(t => {
    t.SG = t.GP - t.GC;
    let percentual = (t.J && t.PTS !== undefined && t.J !== 0) ? ((t.PTS / (t.J * 3)) * 100) : 0;
    t['%'] = Math.round(percentual).toString();
  });
  lista.sort((a, b) => b.PTS - a.PTS || b.V - a.V || b.SG - a.SG);

  tabelaContainer.innerHTML = "";
  if (lista.length === 0) {
    tabelaContainer.innerHTML = `<tr><td colspan="11">Nenhum dado de tabela disponível.</td></tr>`;
    return;
  }

  lista.forEach((time, index) => {
    const posClass = `pos-${index + 1}`;
    const nomeSeguro = escapeHtml(time.nome);
    const nomeNormalizado = String(time.nome || '')
      .trim()
      .toLocaleLowerCase('pt-BR');
    const nomeNaTabela = nomeNormalizado === 'ponta do leste'
      ? `<span class="nome-tabela-responsivo" title="${nomeSeguro}" aria-label="${nomeSeguro}">
          <span class="nome-tabela-completo">${nomeSeguro}</span>
          <span class="nome-tabela-abreviado" aria-hidden="true">PONTA L.</span>
        </span>`
      : nomeSeguro;
    const iconeSeguro = safeHttpUrl(time.iconeURL, './images/favicon.png');
    tabelaContainer.innerHTML += `
      <tr>
        <td class='posicao ${posClass}'>${index + 1}</td>
        <td><div class="tabela-time"><img src="${iconeSeguro}" alt="${nomeSeguro}" class="icone-time">${nomeNaTabela}</div></td>
        <td>${time.PTS}</td><td>${time.J}</td><td>${time.V}</td><td>${time.E}</td><td>${time.D}</td><td>${time.GP}</td><td>${time.GC}</td><td>${time.SG}</td><td>${time['%']}%</td>
      </tr>`;
  });
  console.log("Tabela renderizada.");
}

function mostrarRodada() {
  const container = document.getElementById("lista-jogos");
  
  container.innerHTML = "";
  if (rodadaAtual === -1 || !rodadas[rodadaAtual]) {
    document.getElementById("rodada-titulo").textContent = "Nenhuma Rodada Encontrada";
    console.warn("Nenhuma rodada para mostrar ou rodadaAtual inválida.");
    return;
  }

  const rodada = rodadas[rodadaAtual];
  document.getElementById("rodada-titulo").textContent = `${rodada.numero}ª RODADA`;
  console.log(`Mostrando ${rodada.numero}ª Rodada...`);

  rodada.jogos.forEach(jogo => {
    const div = document.createElement("div");
    div.className = "jogo-novo";

    const dataOriginal = new Date(jogo.data);
    const ano = dataOriginal.getUTCFullYear();
    const mes = dataOriginal.getUTCMonth();
    const dia = dataOriginal.getUTCDate();
    const dataParaExibir = new Date(ano, mes, dia);
    const dataFormatada = jogo.data ? dataParaExibir.toLocaleDateString('pt-BR') : 'Data não definida';

    const timeA = times.find(t => t.id === jogo.timeA) || { nome: jogo.timeA, iconeURL: `img/icones/default.png` };
    const timeB = times.find(t => t.id === jogo.timeB) || { nome: jogo.timeB, iconeURL: `img/icones/default.png` };
    const iconeA = safeHttpUrl(timeA.iconeURL, './images/favicon.png');
    const iconeB = safeHttpUrl(timeB.iconeURL, './images/favicon.png');
    const nomeA = escapeHtml(timeA.nome);
    const nomeB = escapeHtml(timeB.nome);

    div.innerHTML = `
      <div class="jogo-cabecalho">${dataFormatada} • ${escapeHtml(jogo.hora)}</div>
      <div class="jogo-conteudo alinhado">
        <div class="time">
          <img src="${iconeA}" alt="${nomeA}" class="icone-time">
          <span class="nome-time">${nomeA}</span>
        </div>
        <div class="placar">
          <span class="gols">${escapeHtml(jogo.golsA ?? "-")}</span>
          <span>x</span>
          <span class="gols">${escapeHtml(jogo.golsB ?? "-")}</span>
        </div>
        <div class="time">
          <img src="${iconeB}" alt="${nomeB}" class="icone-time">
          <span class="nome-time">${nomeB}</span>
        </div>
      </div>
    `;
    container.appendChild(div);
  });
  console.log(`Rodada ${rodada.numero} renderizada.`);
}

// --- MOSTRAR FINAL ---
function mostrarFinal() {
  console.log("Mostrando final...");
  console.log("Rodadas disponíveis:", rodadas.length);
  console.log("Campeões:", campeoes);
  
  const container = document.getElementById("lista-jogos");
  
  if (!container) {
    console.error("Container 'lista-jogos' não encontrado!");
    return;
  }

  if (campeoes.fase1 && campeoes.fase1 === campeoes.fase2) {
    const campeao = times.find(t => t.id === campeoes.fase1);
    const nome = escapeHtml(campeao?.nome || 'Campeão');
    const icone = safeHttpUrl(campeao?.iconeURL, './images/favicon.png');
    container.innerHTML = `
      <div class="final-wrapper"><div class="jogo-final-preview">
        <div class="final-badge">🏆 CAMPEÃO DA SAPOS LEAGUE</div>
        <div class="jogo-conteudo alinhado"><div class="time"><img src="${icone}" alt="${nome}" class="icone-time">
          <span class="nome-time">${nome}</span></div></div>
        <p>Campeão das duas fases — sem necessidade de final.</p>
      </div></div>`;
    return;
  }
  
  // Verifica se há jogo cadastrado na final
  const temJogoCadastrado = rodadas.length > 0 && rodadas[0].jogos.length > 0;
  
  console.log("Tem jogo cadastrado?", temJogoCadastrado);
  
  if (temJogoCadastrado) {
    // CASO 1: Jogo já cadastrado com times definidos
    const jogo = rodadas[0].jogos[0];
    
    const dataOriginal = new Date(jogo.data);
    const ano = dataOriginal.getUTCFullYear();
    const mes = dataOriginal.getUTCMonth();
    const dia = dataOriginal.getUTCDate();
    const dataParaExibir = new Date(ano, mes, dia);
    const dataFormatada = jogo.data ? dataParaExibir.toLocaleDateString('pt-BR') : 'Data não definida';
    
    const timeA = times.find(t => t.id === jogo.timeA) || { nome: jogo.timeA, iconeURL: `img/icones/default.png` };
    const timeB = times.find(t => t.id === jogo.timeB) || { nome: jogo.timeB, iconeURL: `img/icones/default.png` };
    const iconeA = safeHttpUrl(timeA.iconeURL, './images/favicon.png');
    const iconeB = safeHttpUrl(timeB.iconeURL, './images/favicon.png');
    const nomeA = escapeHtml(timeA.nome);
    const nomeB = escapeHtml(timeB.nome);
    
    container.innerHTML = `
      <div class="final-wrapper">
        <div class="jogo-final-preview">
          <div class="final-badge">GRANDE FINAL</div>
          <div class="jogo-cabecalho">${dataFormatada} • ${escapeHtml(jogo.hora || 'Horário não definido')}</div>
          <div class="jogo-conteudo alinhado">
            <div class="time">
              <img src="${iconeA}" alt="${nomeA}" class="icone-time">
              <span class="nome-time">${nomeA}</span>
            </div>
            <div class="placar">
              <span class="gols">${escapeHtml(jogo.golsA ?? "-")}</span>
              <span>x</span>
              <span class="gols">${escapeHtml(jogo.golsB ?? "-")}</span>
            </div>
            <div class="time">
              <img src="${iconeB}" alt="${nomeB}" class="icone-time">
              <span class="nome-time">${nomeB}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  } else {
    // CASO 2: Jogo ainda não cadastrado - mostra preview com campeões (se houver)
    
    console.log("Entrando no CASO 2 - preview da final");
    
    // Busca informações dos campeões (se definidos)
    let timeFase1 = null;
    let timeFase2 = null;
    
    if (campeoes.fase1) {
      timeFase1 = times.find(t => t.id === campeoes.fase1);
      console.log("Campeão Fase 1:", timeFase1);
    }
    
    if (campeoes.fase2) {
      timeFase2 = times.find(t => t.id === campeoes.fase2);
      console.log("Campeão Fase 2:", timeFase2);
    }
    
    // Monta HTML para Time A (Fase 1)
    const htmlTimeA = timeFase1 ? `
      <div class="time">
        <img src="${safeHttpUrl(timeFase1.iconeURL, './images/favicon.png')}" alt="${escapeHtml(timeFase1.nome)}" class="icone-time">
        <span class="nome-time">${escapeHtml(timeFase1.nome)}</span>
      </div>
    ` : `
      <div class="time">
        <div class="placeholder-time">
          <div class="placeholder-icon">?</div>
          <span class="nome-time-placeholder">Venc. Primeira Fase</span>
        </div>
      </div>
    `;
    
    // Monta HTML para Time B (Fase 2)
    const htmlTimeB = timeFase2 ? `
      <div class="time">
        <img src="${safeHttpUrl(timeFase2.iconeURL, './images/favicon.png')}" alt="${escapeHtml(timeFase2.nome)}" class="icone-time">
        <span class="nome-time">${escapeHtml(timeFase2.nome)}</span>
      </div>
    ` : `
      <div class="time">
        <div class="placeholder-time">
          <div class="placeholder-icon">?</div>
          <span class="nome-time-placeholder">Venc. Segunda Fase</span>
        </div>
      </div>
    `;
    
    const htmlFinal = `
      <div class="final-wrapper">
        <div class="jogo-final-preview">
          <div class="final-badge">GRANDE FINAL</div>
          <div class="jogo-conteudo alinhado">
            ${htmlTimeA}
            <div class="placar-preview">
              <span class="vs-text">VS</span>
            </div>
            ${htmlTimeB}
          </div>
        </div>
      </div>
    `;
    
    console.log("HTML gerado:", htmlFinal.substring(0, 100) + "...");
    container.innerHTML = htmlFinal;
    console.log("HTML inserido no container");
  }
}

// --- DETERMINAR FASE INICIAL ---
async function determinarFaseInicial() {
  console.log("Determinando fase inicial...");

  const fases = ['fase1', 'fase2', 'final'];

  for (const fase of fases) {
    const colecao = fase === 'fase1' ? 'rodadas2026_fase1' :
                    fase === 'fase2' ? 'rodadas2026_fase2' :
                    'rodadas2026_final';

    try {
      const snap = await getDocs(collection(db, colecao));

      if (snap.empty) {
        console.log(`Fase ${fase}: sem rodadas cadastradas, pulando.`);
        continue;
      }

      // Verifica se existe algum jogo sem placar nesta fase (com ou sem data).
      // Um jogo sem placar significa que a fase ainda está em andamento.
      let temJogoPendente = false;
      snap.forEach(doc => {
        const jogos = doc.data().jogos || [];
        if (jogos.some(j => j.golsA === undefined || j.golsA === null ||
                            j.golsB === undefined || j.golsB === null)) {
          temJogoPendente = true;
        }
      });

      if (temJogoPendente) {
        console.log(`Fase inicial determinada: ${fase} (tem jogos pendentes)`);
        return fase;
      }

      console.log(`Fase ${fase}: todos os jogos completos, verificando próxima.`);

    } catch (error) {
      console.error(`Erro ao verificar fase ${fase}:`, error);
    }
  }

  // Todas as fases completas (ou sem dados): abre a final
  console.log("Todas as fases completas. Abrindo final.");
  return 'final';
}

// --- FUNÇÃO DE INICIALIZAÇÃO QUE AGORA ATIVA OS LISTENERS ---
(async () => {
  try {
    // Carrega os campeões primeiro
    await carregarCampeoes();

    // Configura o listener para times
    await carregarTimesEmTempoReal();

    // Determina qual fase deve ser exibida inicialmente
    faseAtual = await determinarFaseInicial();

    // Carrega a fase determinada
    await carregarFase();

    console.log("Inicialização de listeners completa.");
  } catch (error) {
    console.error("Erro na inicialização:", error);
    _mostrarErroConexao();
  }
})();

/**
 * Exibe mensagem de erro amigável quando o Firebase não responde.
 * Mostra um botão para o usuário tentar novamente sem recarregar a página.
 */
function _mostrarErroConexao() {
  const container = document.querySelector('.container');
  if (!container) return;

  container.innerHTML = `
    <div style="
      text-align: center;
      padding: 48px 24px;
      color: var(--text-secondary, #666);
    ">
      <div style="font-size: 48px; margin-bottom: 16px;">📡</div>
      <h2 style="margin-bottom: 8px; color: var(--text-primary, #333);">
        Não foi possível carregar os dados
      </h2>
      <p style="margin-bottom: 24px; max-width: 400px; margin-left: auto; margin-right: auto;">
        Verifique sua conexão com a internet e tente novamente.
      </p>
      <button
        onclick="window.location.reload()"
        style="
          background: var(--primary, #2e7d32);
          color: white;
          border: none;
          padding: 12px 28px;
          border-radius: 24px;
          font-size: 15px;
          cursor: pointer;
        "
      >
        🔄 Tentar Novamente
      </button>
    </div>
  `;
}

// Opcional: Para limpar os listeners quando o usuário sai da página (boa prática)
window.addEventListener('beforeunload', () => {
    if (unsubscribeTimes) {
        unsubscribeTimes();
        console.log("Listener de times desinscrito.");
    }
    if (unsubscribeRodadas) {
        unsubscribeRodadas();
        console.log("Listener de rodadas desinscrito.");
    }
});
