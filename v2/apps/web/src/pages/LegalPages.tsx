import type { ReactNode } from 'react';
import { MIN_AGE } from '@camprl/shared';

function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-10 text-slate-300 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-slate-100 [&_li]:mt-1 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
      <h1 className="text-2xl font-bold text-slate-100">{title}</h1>
      <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
        Rascunho em revisão. Este texto ainda será revisado antes do lançamento público.
      </div>
      {children}
    </article>
  );
}

export function TermsPage() {
  return (
    <LegalLayout title="Termos de uso">
      <h2>1. Sobre o Camp Rocket League</h2>
      <p>
        O Camp Rocket League é uma comunidade feita por fãs para jogadores de Rocket League: perfis,
        campeonatos e, em breve, postagens e clipes. Não temos vínculo com a Psyonix nem com a Epic
        Games.
      </p>

      <h2>2. Quem pode participar</h2>
      <p>
        É preciso ter pelo menos {MIN_AGE} anos. Se você tem menos de 18 anos, use a plataforma com
        o conhecimento dos seus pais ou responsáveis.
      </p>

      <h2>3. Sua conta</h2>
      <ul>
        <li>Mantenha sua senha em segredo. Você é responsável pelo que acontece na sua conta.</li>
        <li>Use uma gamertag que não se passe por outra pessoa nem seja ofensiva.</li>
        <li>Uma conta por pessoa.</li>
      </ul>

      <h2>4. Regras de convivência</h2>
      <ul>
        <li>Respeito acima de tudo: nada de ofensas, discriminação, assédio ou ameaças.</li>
        <li>Sem trapaças, venda de contas, spam ou golpes.</li>
        <li>Sem conteúdo sexual, violento ou ilegal.</li>
        <li>Nos campeonatos, informe os resultados com honestidade.</li>
      </ul>

      <h2>5. Moderação</h2>
      <p>
        Moderadores podem remover conteúdo e suspender ou banir contas que desrespeitem estes
        termos. Ações de moderação ficam registradas.
      </p>

      <h2>6. Encerramento</h2>
      <p>
        Você pode excluir sua conta a qualquer momento em Configurações. Podemos alterar estes
        termos e avisaremos sobre mudanças importantes.
      </p>
    </LegalLayout>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout title="Política de privacidade">
      <h2>1. Dados que coletamos</h2>
      <ul>
        <li>
          Conta: e-mail, senha (guardada só como hash, nunca em texto) e data de aceite dos termos.
        </li>
        <li>Perfil: gamertag, nome de exibição, plataforma, rank, região, bio e avatar.</li>
        <li>
          Login com Discord: o identificador da sua conta Discord, e-mail e avatar, apenas se você
          escolher entrar por ele.
        </li>
        <li>Segurança: sessões ativas, endereço IP e navegador, para proteger sua conta.</li>
      </ul>

      <h2>2. Para que usamos</h2>
      <ul>
        <li>Manter sua conta funcionando e mostrar seu perfil para a comunidade.</li>
        <li>Enviar e-mails de confirmação e de recuperação de senha.</li>
        <li>Prevenir abuso, fraude e acessos indevidos.</li>
      </ul>
      <p>Não vendemos seus dados e não usamos anúncios.</p>

      <h2>3. O que é público</h2>
      <p>
        Seu perfil (gamertag, nome, plataforma, rank, região, bio e avatar) é visível para qualquer
        pessoa. Seu e-mail nunca é exibido.
      </p>

      <h2>4. Seus direitos (LGPD)</h2>
      <ul>
        <li>Acessar e baixar uma cópia dos seus dados em Configurações.</li>
        <li>Corrigir seus dados editando o perfil.</li>
        <li>Excluir sua conta e seus dados em Configurações.</li>
      </ul>

      <h2>5. Cookies</h2>
      <p>
        Usamos apenas um cookie essencial de sessão para manter você conectado. Não usamos cookies
        de rastreamento.
      </p>

      <h2>6. Menores de idade</h2>
      <p>
        A idade mínima é {MIN_AGE} anos. Se soubermos que uma conta pertence a alguém mais novo, ela
        será removida.
      </p>
    </LegalLayout>
  );
}
