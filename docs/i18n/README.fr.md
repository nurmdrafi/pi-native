<a name="pi-native"></a>

# pi-native

<img src="../../docs/assets/pi-native-mark.svg" alt="Logo engrenage et pi de pi-native" width="96">

[![stars](https://img.shields.io/github/stars/nurmdrafi/pi-native?label=stars&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/nurmdrafi/pi-native/ci.yml?label=CI&logo=githubactions&logoColor=2088FF&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/nurmdrafi/pi-native?logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/releases)
[![tests](https://img.shields.io/badge/tests-6822-2ea44f?logo=github&logoColor=ffffff&labelColor=181717&style=flat-square)](../../tests/)
[![last commit](https://img.shields.io/github/last-commit/nurmdrafi/pi-native?label=last%20commit&logo=github&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/commits)
[![license](https://img.shields.io/badge/license-MIT-3DA639?logo=opensourceinitiative&logoColor=3DA639&labelColor=24292f&style=flat-square)](../../LICENSE)
[![pi coding agent](https://img.shields.io/badge/pi-coding_agent-000000?logo=github&logoColor=ffffff&labelColor=24292f&style=flat-square)](https://github.com/earendil-works/pi/tree/main/packages/coding-agent)
[![node](https://img.shields.io/badge/node-%E2%A5%BC%2022.19%20%C2%B7%20.nvmrc%2024-5FA04E?logo=nodedotjs&logoColor=5FA04E&labelColor=24292f&style=flat-square)](#quick-start)
[![macOS](https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=ffffff&labelColor=24292f&style=flat-square)](../../rules/portability.md)
[![Linux](https://img.shields.io/badge/Linux-FCC624?logo=linux&logoColor=FCC624&labelColor=24292f&style=flat-square)](../../rules/portability.md)
[![rust](https://img.shields.io/badge/rust-default-000000?logo=rust&logoColor=ffffff&labelColor=24292f&style=flat-square)](#quick-start)
[![XERJ Corpus Hub contributor](https://hub.xerj.org/contributors/nurmdrafi/badge.svg)](https://hub.xerj.org/contributors/nurmdrafi)
[![Rex](https://img.shields.io/badge/Rex-optional-555?labelColor=24292f&style=flat-square)](../../docs/subagents.md)
[![contributors](https://img.shields.io/github/contributors/nurmdrafi/pi-native?style=flat-square)](https://github.com/nurmdrafi/pi-native/graphs/contributors)
[![skills](https://img.shields.io/badge/skills-manual-8CA1AF?logo=readthedocs&logoColor=8CA1AF&labelColor=24292f&style=flat-square)](../../docs/skills.md)
![Harness engineering: Codex](../../docs/assets/codex-harness-badge.svg)
[![issues](https://img.shields.io/github/issues/nurmdrafi/pi-native?label=issues&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/issues)
[![extensions](https://img.shields.io/badge/extensions-ts-555?labelColor=24292f&style=flat-square)](../../extensions/README.md)

[English](../../README.md#pi-native) · [বাংলা](README.bn.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Français** · [Español](README.es.md)

Les badges CI et release indiquent respectivement la branche par défaut du dépôt et la dernière version publiée.

**Gardez Pi. Envoyez moins de résultats de compilation et de test au modèle.** pi-native utilise l’[agent de programmation Pi](https://github.com/earendil-works/pi) officiel et conserve ses sessions, fournisseurs et compétences. Superbash renvoie un bref aperçu et le code de sortie ; si la sortie complète est enregistrée, une référence permet de récupérer les lignes manquantes sans relancer la commande.

Dans un [test de recherche hors ligne](#first-task), Superbash a renvoyé environ 800 octets sur un résultat de 3 148 octets, en conservant la sortie complète pour sa récupération.

<a href="#quick-start"><picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/benchmark-intro-mobile.svg">
  <img src="../../docs/assets/benchmarks/benchmark-intro.svg" width="680" alt="Essayer pi-native : nouvelle installation et Pi existant. Dans un essai apparié : 30.5% de jetons d’entrée non mis en cache en moins, coût estimé par réussite inférieur de 12.5%, médiane observée de 12.72 s contre 13.14 s.">
</picture></a>

Lors de l’essai apparié GPT-6-Luna Low face à [Microsoft FreeHand](https://github.com/microsoft/FreeHand), les deux ont réussi 24/24. pi-native a utilisé davantage de jetons d’entrée et de sortie au total, et l’essai n’a pas établi d’avantage de vitesse. [Voir le graphique et les conditions](#benchmarks).

[Démarrage rapide](#quick-start) · [Fonctionnalités](#features) · [Mesures de performance](#benchmarks) · [Architecture](#architecture) · [Référence](#reference)

<a name="quick-start"></a>

## <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> Démarrage rapide

<a name="fresh-checkout"></a>

### <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> Nouvelle copie

**Commencez ici si `~/.pi/agent` n’existe pas.** Sur macOS ou Linux, copiez le bloc ci-dessous pour récupérer l’[aperçu public de Superbash](https://github.com/nurmdrafi/pi-native/commit/d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf) à une révision précise et vérifier les prérequis. Il s’arrête si ce répertoire existe déjà. Cet aperçu précède les objectifs persistants ; pour une version étiquetée, utilisez [son propre README](https://github.com/nurmdrafi/pi-native/releases/latest). Il faut Git et un hôte macOS ou Linux pour le récupérer. La compilation exige Node, Rust, les outils de compilation C et Pi, comme indiqué ci-dessous. Les fonctionnalités décrites correspondent à la copie de travail de ce README. L’aperçu épinglé peut manquer de fonctions et de tests plus récents, dont les objectifs persistants et le test de récupération de recherche. Si Git ne peut pas récupérer le commit, arrêtez-vous et vérifiez sa disponibilité avant de choisir une autre révision. Une autre révision peut proposer d’autres fonctions.

```sh
destination="$HOME/.pi/agent"
test ! -e "$destination" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$destination" &&
  git -C "$destination" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$destination/scripts/setup.sh" --check
```

Compilez l’aperçu après la vérification des prérequis. Utilisez `--install` uniquement si vous voulez que setup installe les prérequis manquants ; il peut demander sudo. Les deux formes téléchargent les dépendances npm et peuvent compiler `rg` et `fd` dans la copie de travail. Même sans option, setup peut utiliser un gestionnaire de paquets pour installer `gh` ou `jq`.

```sh
cd "$HOME/.pi/agent"
sh scripts/setup.sh
# To provision missing prerequisites instead: sh scripts/setup.sh --install
```

Une fois la configuration terminée, vérifiez l’installation :

```sh
export PATH="$HOME/.pi/agent/bin:$PATH"
pidoc
```

Attendez zéro ligne **FAIL** de `pidoc`. Lancez ensuite `pi` depuis votre projet. Utilisez `/login` pour vous connecter et `/model` pour choisir un modèle. Pour garder `pidoc` disponible dans les nouveaux shells, ajoutez l’export PATH au fichier de démarrage du shell. Si setup ou `pidoc` signale un échec, lisez la ligne concernée et consultez le [guide de configuration et de développement](../../docs/development.md#requirements) avant de continuer.

<a name="existing-pi-installation"></a>

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> Installation Pi existante

**Essayez sans remplacer votre profil (prototype local macOS).** Dans une copie pi-native compilée contenant le prototype, avec Node et les dépendances du SDK Pi déjà disponibles :

```sh
sh scripts/try-pi-native.sh
```

Une réussite signifie que le profil temporaire a chargé Superbash et vérifié un tour d’outil scripté sans accès réseau. Le prototype ne copie pas vos identifiants, ne modifie pas votre configuration Pi, n’installe pas de paquets et ne contacte pas de fournisseur de modèles. Il supprime le profil temporaire à sa fermeture. Il ne figure pas dans l’aperçu public épinglé et ne constitue ni une installation sur machine vierge ni un installateur de version.

Pour une copie pi-native existante, inspectez `git status` et la révision avant de mettre à jour selon votre procédure Git habituelle. Pour une installation Pi simple, gardez une sauvegarde privée et examinez les paramètres, instructions, extensions et collections dans une copie distincte avant de les rapprocher des vôtres. Setup compile dans la copie contenant le script. Les sessions et l’authentification existantes restent dans le stockage local de Pi. Voir [état propre à la machine](../../docs/machine-local.md).

Pour examiner le même aperçu public sans modifier votre répertoire Pi, choisissez un chemin inutilisé et lancez ce qui suit. Cela vérifie les prérequis sans activer l’aperçu ni le fusionner avec votre configuration.

```sh
preview="$HOME/pi-native-preview"
test ! -e "$preview" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$preview" &&
  git -C "$preview" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$preview/scripts/setup.sh" --check
```

Comparez les paramètres et extensions de l’aperçu aux vôtres avant toute modification. Ce guide ne propose aucune commande de migration automatique.

Pour compiler cette copie distincte, lancez `sh "$preview/scripts/setup.sh"` après avoir examiné les effets de l’installation ci-dessus. Setup peut utiliser un gestionnaire de paquets système même sans `--install`. Une fois les dépendances et le binaire natif compilés, vérifiez le démarrage sans votre configuration Pi existante ni connexion :

```sh
mkdir -p "$preview/home" "$preview/project"
cd "$preview/project" &&
  printf '%s\n' '{"type":"get_state"}' | \
    HOME="$preview/home" PI_CODING_AGENT_DIR="$preview" PI_OFFLINE=1 \
    pi --agent-dir "$preview" --offline --no-session --mode rpc --no-approve
```

Une réponse réussie contient `"command":"get_state"` et `"success":true`. Avec un répertoire personnel vide, un avertissement indiquant qu’aucun modèle n’est disponible est attendu. Ce contrôle hors ligne a utilisé l’hôte Pi installé, les dépendances locales existantes et le binaire Superbash. Les quatre binaires natifs ont aussi été compilés hors ligne depuis la source épinglée avec une copie du cache Cargo. Un appel direct au Superbash fraîchement compilé a renvoyé le texte et le code de sortie attendus. Ces contrôles ne vérifient ni une installation propre des dépendances ni une première tâche authentifiée. Pour utiliser un fournisseur dans l’aperçu distinct, lancez Pi depuis votre projet en sélectionnant le répertoire de l’aperçu :

```sh
preview="$HOME/pi-native-preview"
pi --agent-dir "$preview"
```

Utilisez `/login` et `/model` dans cette session. Son authentification et son stockage de sessions par défaut sont séparés de votre répertoire Pi existant. Pi peut encore découvrir les compétences utilisateur et les ressources des projets approuvés. Ce parcours interactif s’est ouvert hors ligne avec les mêmes dépendances réutilisées et sans modèle configuré. Il n’a pas été vérifié de bout en bout avec un fournisseur.

`--check` indique les prérequis sans modifier la machine. `--install` peut installer les prérequis système manquants, utiliser des gestionnaires de paquets et demander sudo. macOS exige des outils en ligne de commande fonctionnels. Linux exige un compilateur C, un éditeur de liens et make. Node 22.19 ou ultérieur, npm, Rust 1.88 ou ultérieur, Git, curl et un hôte Pi résolvable sont nécessaires. Setup compile Superbash, pidx et Docheck et lie les paquets Pi de l’hôte. Il utilise `rg` avec PCRE2 et `fd` adaptés ou installe des copies locales à la copie de travail. Voir [configuration et développement](../../docs/development.md#requirements) pour les détails par plateforme.

Utilisez `/login` pour votre fournisseur et `/model` pour choisir un modèle configuré. Les paramètres du dépôt sélectionnent `zai/glm-5.3` avec un niveau de réflexion moyen. Choisissez un fournisseur accessible à votre compte. Gardez les identifiants dans le stockage d’authentification local de Pi. Par défaut, Pi demande si le projet est digne de confiance. Examinez ses instructions avant de l’approuver. Pi accepte `--approve` et `--no-approve` pour un seul lancement.

Par exemple, la vérification isolée des prérequis de l’aperçu s’est terminée par cette sortie :

```text
== optional: Rex is unavailable on this host (needed only for subagents)
== setup prerequisites ready
```

Conservez l’export PATH dans `~/.zshenv` ou `~/.bashrc` si nécessaire. Une exécution saine de `pidoc` ne signale aucune ligne FAIL. Vérifiez les avertissements concernant PCRE2, le PATH du shell et Rex facultatif avant de diagnostiquer une commande absente.

<a name="first-task"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Première tâche

**Vérifiez Superbash avant de vous connecter.** Depuis la copie pi-native que vous avez compilée, lancez :

```sh
./bin/superbash --command 'printf "%s\n" pi-native-ready' --timeout 5
```

Cherchez `pi-native-ready` dans le résultat JSON et vérifiez `"exit_code":0`. Cela confirme l’exécution de l’outil shell natif. Aucun fournisseur n’est appelé et cela ne confirme pas qu’un modèle peut utiliser l’outil. Si le binaire manque, terminez la compilation de cette copie avant de continuer.

**Essayez avec Pi.** Dans un projet de confiance dont vous connaissez la commande de test, lancez `pi` pour la configuration choisie, puis essayez cette invite :

> Exécute le plus petit test pertinent du projet. Indique la commande et le code de sortie,
> et, en cas d’échec, le premier fichier et la première ligne concernés. Ne modifie rien.

Une réponse utile nomme le test et indique son code de sortie. Un test réussi n’a aucun fichier en échec à signaler. Si aucun test pertinent n’est disponible, demandez à l’agent de le dire sans inventer de résultat.

Si une commande produit plus de sortie que l’aperçu ne peut en afficher, utilisez la référence enregistrée pour récupérer les lignes manquantes sans relancer le test.

Dans une copie qui le contient, le [test de récupération de recherche](../../benchmark/superbash-search-recovery.mjs) vérifie ce parcours sans modèle. Il n’est pas inclus dans l’aperçu épinglé.

```sh
node benchmark/superbash-search-recovery.mjs
```

Dans ce test, limiter la recherche à un fichier connu donne la même réponse à une correspondance en un appel au lieu de deux. L’extrait indique les octets renvoyés, pas les jetons du fournisseur :

```json
{
  "focusedCase": {
    "broadThenPageBytes": 1398,
    "focusedBytes": 33,
    "broadThenPageCalls": 2,
    "focusedCalls": 1
  }
}
```

Une recherche ciblée fonctionne lorsque le fichier est connu. Si la tâche exige toutes les correspondances, parcourez la sortie enregistrée par pages. Le test vérifie la récupération complète et conserve un code de sortie non nul pour une recherche incomplète.

<a name="features"></a>

## <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> Fonctionnalités

Les compilations et tests peuvent produire des pages de sortie alors que l’erreur utile tient en quelques lignes. Demandez par exemple à Pi de lancer le test le plus proche de vos modifications et de signaler le premier échec. Superbash exécute la commande une fois, renvoie un résultat limité et peut enregistrer la sortie complète localement pour la suite. Les éléments restent disponibles sans envoyer tout le journal dans la conversation d’un coup. La recherche de sessions, les outils navigateur et les agents Rex peuvent être chargés au besoin.

<a name="available-tools"></a>

### <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> Outils disponibles

Superbash est l’outil utilisé par défaut par le modèle. D’autres outils peuvent être activés pendant une session. Des commandes peuvent être disponibles dans le terminal avant que leurs schémas d’outils entrent dans le contexte du modèle.

Cette copie sélectionne le transport SSE et désactive la compaction automatique dans `settings.json`. Examinez ces valeurs par défaut pour votre fournisseur et les longues sessions.

[Shell et permissions](#shell-and-permissions) · [Historique, objectifs et transfert](#history-goals-and-handoff) · [Navigateur et médias](#browser-and-media) · [Agents Rex](#rex-workers) · [Découverte des commandes](#commands-and-session-ui) · [Animaux](#desktop-pet-controls) · [Tableau de bord](#dashboard-and-private-usage)

<a name="shell-and-permissions"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Shell et permissions

Superbash démarre un agent Rust au premier usage et le réutilise tant qu’il est vivant. L’agent lit stdout et stderr simultanément. Les gros résultats peuvent être enregistrés localement avec un aperçu compact. Si une réponse se perd après soumission, examinez les effets de la commande avant de réessayer. Les délais et annulations ciblent le groupe de processus du shell. Voir le [guide d’exécution](../../docs/native/superbash.md).

Activez le [contrôle des permissions](../../extensions/README.md#configuring-rules) avec `/extension on permission-gate`, puis inspectez ses règles avec `/permissions`. Il vérifie les appels d’outils Pi et peut demander confirmation avant une opération destructive. Il ne fournit pas de bac à sable du système.

<a name="history-goals-and-handoff"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Historique, objectifs et transfert

Une demande d’historique correspondante peut activer pidx pour ce tour. Utilisez `/pidx on` pour le garder disponible, `/pidx status` pour vérifier son mode et `/pidx off` pour désactiver la recherche automatique. Il interroge les journaux locaux de session et peut enregistrer les gros extraits dans un fichier plutôt que de les inclure directement. Voir [pidx](../../docs/native/pidx.md) pour les périmètres des données et le format de sortie.

`/goal set <objective>` enregistre un objectif sur la branche de session. `/goal` ouvre le menu interactif. Le statut affiche la progression, l’usage enregistré et les totaux incomplets. La continuation peut effectuer des appels supplémentaires au fournisseur. Mettez en pause avec `/goal pause` et reprenez avec `/goal resume`. `/goal clear` retire l’objectif de la branche actuelle. Les interruptions et erreurs du fournisseur peuvent suspendre la continuation pour examen.

En mode interactif, `/handoff <goal>` utilise le modèle sélectionné pour préparer un transfert de contexte. Relisez et modifiez le brouillon avant d’ouvrir la nouvelle session. L’extension peut proposer un transfert une fois par session à la limite de tours configurée. Le brouillon peut inclure le contexte du projet. Voir le [comportement de l’extension](../../extensions/README.md#persistent-goals).

<a name="browser-and-media"></a>

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> Navigateur et médias

Pour Chrome, activez le débogage distant à `chrome://inspect/#remote-debugging`. Ouvrez Chrome normalement et approuvez la connexion à la demande. Utilisez ensuite `/browser on` et `/browser pages`. Sélectionnez un onglet puis confirmez l’autorisation à la demande, ou choisissez-le par son identifiant avec `/browser grant <id>`. Sélectionner un onglet seul ne donne pas accès. `/browser pause` arrête les nouveaux appels et `/browser off` libère le pont en laissant les onglets ouverts. Le pont peut accéder au contenu connecté des onglets autorisés. Voir le [guide du navigateur](../../extensions/chrome-devtools-mcp/SETUP.md).

Pour une application déjà active sur la boucle locale, `/browser verify http://localhost:3000` vérifie les vues bureau et mobile avec Playwright et Chromium installés dans le projet, avec prise en charge de `routeWebSocket` (1.48+). `/browser evidence http://localhost:3000` enregistre les artefacts locaux.

`/media on` charge le visualiseur d’images local à la demande ; `/media off` masque son outil au modèle. L’[aperçu multimédia](../../docs/development.md#local-media-previews) autonome combine des images existantes sans démarrer Pi.

<a name="rex-workers"></a>

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> Agents Rex

Installez Rex séparément sur un hôte compatible et consultez `rex new --help`. `/subagents <agent> <task>` active la création d’agents pour la session. Nommez les fichiers ou répertoires que chacun peut modifier. Les périmètres qui se chevauchent attendent ; les autres peuvent travailler ensemble. Utilisez `/workers` pour inspecter les résultats et `/subagents off` pour masquer les outils après le dernier suivi.

Les budgets des rôles peuvent limiter le temps, les tours et le coût déclaré. Le rôle reviewer fourni et de nombreux autres déclarent `budget: none`. Vérifiez le rôle avant de le lancer. Un usage non déclaré ne permet pas de faire respecter un plafond de coût. Un agent repris ne conserve pas son plafond initial. La dépense totale des agents reste à la charge de la session parente. Les reprises et les enfants dont le parent se termine ont d’autres limites décrites dans le [guide Rex](../../extensions/subagents/README.md#budgets). Consultez les [règles d’orchestration](../../docs/subagent-orchestration.md) avant de déléguer des écritures.

<a name="commands-and-session-ui"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Commandes et interface de session

Utilisez `/extension list` pour découvrir les extensions facultatives et `/extension on NAME` pour en charger une dans la session actuelle. La disponibilité des commandes ne signifie pas que leur outil destiné au modèle est actif.

`/commands` recherche les commandes installées et prépare un exemple choisi dans le champ de saisie. Relisez le brouillon avant de l’envoyer. `/context` liste les instructions chargées, `/recall` sélectionne une leçon du projet enregistrée dans Git et `/worktree list` affiche les copies de travail Git locales. `/web` prépare une recherche. Les rapports en lecture seule acceptent les flèches, Page Up et Page Down, le défilement à la souris, **C** pour copier et **Esc** pour fermer. La sélection et la capture des onglets ont leurs propres confirmations.

<a name="desktop-pet-controls"></a>

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> Commandes de l’animal de bureau

`/pets` ouvre le sélecteur de compagnon. `/pets NAME` en sélectionne un directement. Utilisez `/pets show` pour ouvrir le compagnon de bureau. Sur macOS, on peut le déplacer sans retirer le focus au terminal. Un clic gauche le caresse et un clic droit le nourrit. Les mêmes actions existent via `/pets pet` et `/pets feed`. Utilisez `/pets overlay` pour le fixer près de Rex, `/pets detach` pour le détacher, `/pets widget` pour la version terminal et `/pets off` pour le fermer. Le mode bureau nécessite les outils en ligne de commande Swift. Voir le [guide du compagnon](../../extensions/pet/README.md).

<a name="dashboard-and-private-usage"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Tableau de bord et usage privé

Compilez le tableau de bord une fois avec `npm run dashboard:build`, puis lancez `npm run dashboard` et ouvrez `http://127.0.0.1:8787`. Il lit les journaux locaux et utilise pidx pour les sessions terminées. Le serveur écoute sur la boucle locale. Les vues couvrent les sessions, l’activité en direct, les agents et les contrôles. L’usage et les coûts en USD dépendent des données enregistrées par le fournisseur.

Les rapports peuvent contenir des chemins de projet et des détails de session. Pour modifier le port, le répertoire des journaux ou l’alerte de coût, voir les [paramètres d’environnement](#configuration-and-refresh). Pour un registre local des échecs, lancez `/extension on tool-errors`. Il enregistre les catégories et codes de sortie facultatifs dans `.cache/errors/`, sans données brutes d’outils ou de fournisseurs. Il ne consigne que les échecs observés après activation. Pour agréger les nouvelles sessions jusqu’à maintenant, lancez :

```sh
END="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
python3 scripts/pi-usage-audit/audit.py --end "$END" --fresh-only --summary-json
```

Voir le [guide d’audit d’usage](../../scripts/pi-usage-audit/README.md) pour choisir la période et traiter les sorties privées. Ne publiez pas de transcriptions brutes ni d’identifiants avec les rapports.

<a name="skills--subagents"></a>

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> Compétences et sous-agents

Utilisez une compétence comme `/skill:code-reviewer` ou `/skill:systematic-debugging` pour une tâche précise. L’[index des compétences](../../docs/skills.md) décrit leurs buts. Choisissez un [rôle Rex](../../docs/features.md#agent-roles), par exemple `/subagents reviewer review the staged changes`, et donnez-lui un périmètre de fichiers. Voici les rôles disponibles. Chacun peut nécessiter ses propres outils ou identifiants.

- Revue et vérification : `reviewer` vérifie la justesse, `architect-reviewer` la structure, `security-reviewer` les frontières de confiance, `verifier` les critères d’acceptation et `ui-verifier` une interface active dans Chrome.
- Mise en œuvre : `worker` gère les changements généraux, `frontend-engineer` le frontend, `auth-worker` l’authentification, `map-engineer` les cartes et `rust-engineer` Rust.
- Enquête : `scout` cartographie le code, `build-diagnoser` diagnostique les échecs de compilation, `researcher` cherche sur le Web, `sentry-triage` enquête sur Sentry et `session-auditor` analyse l’historique des sessions.
- Planification et maintenance : `product-manager` rédige des briefs, `docs-optimizer` révise les instructions et la documentation, `bench-runner` lance les évaluations et `pi-mechanic` travaille sur le harnais.

Pour les invites réutilisables comme `/standup`, `/optimize-docs` et `/update-changelog`, voir l’[index des invites](../../docs/features.md#prompt-templates). Les modèles d’invite peuvent démarrer un tour du modèle.

Les compétences fournissent des instructions propres à une tâche lorsqu’elles sont invoquées explicitement ; leur contenu n’a donc pas à être chargé à chaque session. Essayez `/skill:systematic-debugging` pour enquêter sur un échec, `/skill:archify` pour un diagramme ou `/skill:documentation-writer` pour la documentation développeur. Certaines compétences exigent des outils ou identifiants supplémentaires. Consultez le [catalogue complet](../../docs/skills.md) pour la liste et les prérequis.

Les modèles d’invite démarrent des tours du modèle. `/critical-thinking` diagnostique un problème, `/optimize-docs` révise la documentation, `/standup` résume les commits, `/ticket` prépare un ticket produit et `/update-changelog` met à jour un journal des modifications. `/issue` traite les issues, `/issue-orchestrator` coordonne les issues et agents, et `/harness-watch` examine les retours du harnais. `/commit-and-push` et `/pr-merge-assist` demandent des actions Git ou GitHub. Examinez le modèle d’invite et ses actions proposées avant d’accepter toute opération externe ou Git.

<a name="benchmarks"></a>

## <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Mesures de performance

Les graphiques de ressources utilisent des exécutions scriptées. L’essai de programmation apparié ci-dessous mesure les résultats, le temps et le coût estimé du modèle.

<a name="resource-use-across-13-published-harnesses"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Usage des ressources de 13 environnements publiés

Le [test de ressources de KonghaYao](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results) utilise un fournisseur scripté local et l’échantillonnage de l’arbre des processus. Les lignes publiées regroupent plusieurs lots et hôtes. L’instantané ci-dessous a été récupéré le 19 décembre 2026. Il conserve les unités mémoire rapportées et identifie nos mesures distinctes. La ligne Pi publiée correspond à Pi standard. Aucune de ces lignes n’a été testée directement face à pi-native dans les conditions publiées. Le [graphique en direct](https://konghayao.github.io/harness-perf-benchmark/) du projet utilise un autre jeu de données généré ; sa liste et ses valeurs peuvent donc différer de cet instantané du README.

<details>
<summary>Résultats des ressources : versions, CU, CPU et RSS (CU croissants)</summary>

| Harnais | Version | CU | CPU moyen / pic | RSS moyen / pic (MiB) |
| --- | --- | ---: | ---: | ---: |
| [ccode](https://github.com/MoyaMryia/ccode) † | c8fb352 | 0.114 | 47.2% / 99.0% | 3.8 / 4.4 |
| [Pi](https://github.com/earendil-works/pi) | 0.85.1 | 1.271 | 65.5% / 128.8% | 186.2 / 234.4 |
| [Codex CLI](https://github.com/openai/codex) | 0.155.1 | 1.383 | 10.5% / 26.0% | 123.4 / 163.7 |
| [pi-native ‡](../../benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md) | SDK replay | 2.032 | — / 169.0% | — / 224.8 |
| [peri](https://github.com/KonghaYao/peri) | 3.17.0 | 2.102 | 32.6% / 43.7% | 54.7 / 71.7 |
| [Grok Build](https://x.ai/build) † | 1.0.41 | 2.357 | 26.9% / 63.8% | 96.7 / 102.6 |
| [Claude Code](https://github.com/anthropics/claude-code) | 2.1.277 | 2.828 | 71.8% / 122.4% | 310.9 / 351.0 |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) | 0.1.5-rc.2 | 3.101 | 46.3% / 128.0% | 185.6 / 231.2 |
| [Cline](https://github.com/cline/cline) † | 3.0.62 | 3.397 | 23.3% / 138.4% | 443.5 / 706.1 |
| [Kimi Code](https://www.kimi.com/code) † | 2.0.0 | 4.364 | 63.5% / 176.8% | 491.9 / 603.6 |
| [Antigravity CLI](https://antigravity.google/) † | 1.2.7 | 4.593 | 173.4% / 213.0% | 208.6 / 225.1 |
| [OpenCode v2](https://github.com/anomalyco/opencode) † | 2.0.10 | 9.595 | 48.6% / 105.2% | 576.1 / 849.6 |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent) † | 0.21.3 | 10.706 | 73.1% / 131.8% | 147.3 / 201.1 |
| [MiniMax Code](https://github.com/MiniMax-AI/minimax-code) | 0.4.12 | 31.995 | 98.1% / 177.8% | 617.6 / 892.0 |

</details>

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/resource-cohorts-mobile.svg">
  <img src="../../docs/assets/benchmarks/resource-cohorts.svg" width="900" alt="Score global, pic CPU et pic RSS, triés par ordre croissant. Le bleu canard indique le rejeu local distinct de pi-native. Ces mesures ne constituent pas un classement direct.">
</picture>

[Ouvrir le graphique pour petit écran](../../docs/assets/benchmarks/resource-cohorts-mobile.svg)

La source indique trois exécutions scriptées en série de 100 tours avec environ 4 KB par réponse. Le CPU est par cœur et la RSS inclut l’arbre des processus. CU est son intégrale combinée CPU et mémoire en bêta. † indique des lots ou hôtes distincts. Le pic CPU de ccode est un artefact d’échantillonnage. Le [code source du graphique](https://github.com/KonghaYao/harness-perf-benchmark/blob/main/scripts/perf/gen-chart-data.ts#L379-L381) divise les octets RSS par 1 048 576 ; le graphique utilise donc MiB pour les valeurs étiquetées MB dans la table publiée. ‡ Chaque graphique trie les valeurs affichées par ordre croissant. Le bleu canard marque un essai local distinct, sans comparaison directe.

Notre [rejeu du SDK pi-native](../../benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md) distinct a réussi **300/300** réponses scriptées sur trois essais de 100 tours. Médianes : **5.505 s** de temps écoulé, **169.0%** de pic CPU échantillonné (un cœur = 100%), **224.8 MiB** de pic RSS et **2.032 CU bruts échantillonnés**. Les CU bruts locaux additionnent les secondes cœur échantillonnées à la RSS intégrée en GiB-secondes sans étalonnage. L’hôte, la charge et la méthode diffèrent du test publié ; ce sont des mesures locales, pas un classement.

Le rapport publié liste OpenCode v1, [Qwen Code](https://github.com/QwenLM/qwen-code) et [GitHub Copilot CLI](https://github.com/github/copilot-cli) comme intégrations sans résultat de ressources dans cette table. Aucun résultat apparié n’est présenté pour [nwyin/pi-freehand](https://github.com/nwyin/pi-freehand) ou [Pi-Bolt](https://github.com/opensec-git/Pi-Bolt).

Pour d’autres approches des agents de programmation, voir [Aider](https://github.com/Aider-AI/aider) et [mini-swe-agent](https://github.com/SWE-agent/mini-swe-agent). Ces liens n’impliquent pas de test apparié avec pi-native.

<a name="matched-coding-run-pi-native-freehand-and-codex-cli"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Essai de programmation apparié : pi-native, FreeHand et Codex CLI

L’essai apparié du 18 décembre utilisait GPT-6-Luna à effort faible, avec 24 essais par environnement ci-dessous. Tous ont réussi leurs contrôles indépendants, sans violation de périmètre détectée. Le bras pi-native utilisait une configuration antérieure ; son commit exact n’a pas été enregistré.

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/harness-benchmark-mobile.svg">
  <img src="../../docs/assets/benchmarks/harness-benchmark.svg" width="768" alt="Essai apparié : les trois environnements ont réussi 24 sur 24. pi-native utilisait moins de jetons d’entrée non mis en cache et coûtait moins par réussite que Microsoft FreeHand, mais utilisait plus d’entrée totale. Les médianes ne prouvent pas un avantage de vitesse.">
</picture>

Les trois ont obtenu autant de réussites. pi-native avait le coût estimé par réussite le plus bas et la médiane observée la plus basse dans cet échantillon. L’ordre temporel observé seul ne démontre pas un avantage de vitesse reproductible.

La différence médiane entre pi-native et Microsoft FreeHand était de 0.418 s. L’intervalle par groupes de tâches allait de −1.258 à +1.629 s. L’estimation Codex utilise la borne supérieure car ses écritures de cache n’étaient pas rapportées séparément. Les prix sont des estimations équivalentes à l’API, pas des factures réelles.

La réduction de **30.5%** concernait uniquement l’entrée non mise en cache. pi-native a utilisé **6.8% de plus en entrée totale** et **7.2% de plus en sortie** que Microsoft FreeHand.

Voir le [rapport de l’essai apparié](../../benchmark/runs/freehand-vs-pi-compact-2026-12-18.md) pour les détails et l’incertitude, le [guide des mesures](../../docs/benchmarks.md) pour les autres essais et les [archives des preuves](../../docs/historical-evidence.md) pour les comparaisons anciennes.

<a name="search-recovery-fixture"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Test de récupération de recherche

Les deux parcours trouvent la même correspondance. Si le fichier cible est connu, une recherche ciblée évite une lecture de page supplémentaire. Le graphique indique les octets renvoyés, sans compter les jetons du fournisseur ni comparer avec RTK.

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/search-recovery-mobile.svg">
  <img src="../../docs/assets/benchmarks/search-recovery.svg" width="680" alt="Une recherche large suivie de pagination a renvoyé 1,398 octets en deux appels. Une recherche ciblée a renvoyé 33 octets en un appel pour la même correspondance.">
</picture>

<a name="what-the-measurements-support"></a>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> Ce que montrent les mesures

| Claim | Evidence |
| --- | --- |
| Same pass rate as Microsoft FreeHand | 24/24 in each arm of one matched run. |
| Lower estimated cost per pass and fewer uncached tokens | 12.5% and 30.5% lower, respectively; total input and output were higher. |
| Faster than Microsoft FreeHand | Not established; the timing interval includes zero. |
| Lower resource use than stock Pi or equivalence to RTK | Not established; no matched stock Pi or command-by-command RTK run is shown here. |

<a name="local-checks-and-published-resource-measurements"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> Contrôles locaux et mesures de ressources publiées

[Démarrage CLI et graphiques de ressources](../../docs/benchmarks.md#offline-startup-and-scripted-tasks)

La sonde d’aide locale a mesuré 20 exécutions par condition. Elle n’a ouvert aucune session ni invoqué de modèle. Des tests scriptés distincts de lecture, modification et test ont réussi 27/27 pour Pi et Claude Code. Pi a pris environ 439–443 ms par processus et Claude environ 149–150 ms sur ces tests. Les transports et outils différaient. Claude avait la médiane de processus la plus basse, tandis que Pi renvoyait moins d’octets sur les trois. [Oh My Pi](https://github.com/can1357/oh-my-pi) a réussi 15/15 dans un lot distinct, sans établir de vainqueur chronométré face à Pi. Dans des tests antérieurs de récupération de modifications ciblées, Pi produisait moins de texte tandis que Oh My Pi résolvait une modification ambiguë que Pi rejetait sans ancre voisine. Voir le [tableau des résultats](../../benchmark/competitor-scorecard.md) pour les versions et limites.

Pour `--help` seul à froid, Oh My Pi a mesuré 13.5 ms, Codex CLI 16.8 ms et Pi 146.4 ms en médiane. Ces sondes n’ont ouvert aucune session ni chargé d’extension Pi ; elles ne départagent pas les tâches de programmation. Une mesure distincte du démarrage avec un cache de compilation neuf donnait 195.1 ms pour Pi avec ses outils intégrés contre 253.2 ms avec les adaptateurs natifs. Ces anciens adaptateurs ne mesurent pas le profil Superbash actuel.

Régénérez les graphiques avec `python3 scripts/render-harness-comparison.py`. Appliquez le même thème à l’architecture et aux diagrammes archivés avec `python3 scripts/theme-doc-diagrams.py`.

<a name="architecture"></a>

## <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> Architecture

La configuration du dépôt retire les outils intégrés de lecture, écriture, modification et Bash de Pi. L’[extension Superbash](../../extensions/superbash/index.ts) gère l’interface d’outils de Pi et délègue l’exécution à l’[agent Rust](../../rust-tools/superbash/). Les outils facultatifs peuvent se connecter à des processus séparés comme Chrome et Rex. Voir le [catalogue des extensions](../../extensions/README.md) pour l’intégration et l’[index des tests](../../tests/README.md) pour la couverture par composant.

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/architecture/pi-native-mobile.svg">
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/assets/architecture/pi-native-dark.svg">
  <img src="../../docs/assets/architecture/pi-native-light.svg" width="700" alt="Pi transmet un appel shell à l’extension Superbash puis à l’agent Rust et au shell local. Le résultat fournit aperçu et statut, avec un fichier de récupération s’il est enregistré. Navigateur, pidx et Rex sont disponibles au besoin.">
</picture>

- **Ce qui reste dans Pi.** Pi conserve la sélection du fournisseur, les sessions et le contexte du projet. Superbash modifie l’exécution des commandes locales et la quantité de sortie envoyée au modèle ; il ne remplace pas la boucle du modèle Pi.
- **En cas de sortie tronquée.** Superbash sépare le code de sortie de l’aperçu. Si une longue compilation masque la ligne d’échec et que le résultat fournit un chemin de récupération, recherchez ou parcourez le journal enregistré au lieu de relancer la compilation. Un aperçu n’est pas un journal complet.
- **Chargement à la demande.** Une extension installée ou une commande visible ne signifie pas que son schéma est dans le contexte du modèle. Utilisez `/extension list` pour voir les extensions et chargez celle de la tâche. Les outils facultatifs ne transforment pas le shell local en bac à sable.

<a name="reference"></a>

## <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> Référence

<a name="reusable-scripts"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Scripts réutilisables

Utilisez `npm run workflow -- help` dans la copie de travail ou `node "$HOME/.pi/agent/scripts/workflow.mjs" help` depuis un autre dépôt. La commande interactive `/workflow` expose des raccourcis locaux. Par exemple, `/workflow review summary` donne les nombres de fichiers de l’arbre de travail et `/workflow check whitespace` vérifie les changements suivis. Un aperçu limité peut omettre des lignes ; examinez le diff Git complet du périmètre au besoin.

```sh
node scripts/workflow.mjs catalog
npm run release:prep -- summary v1.83.0 HEAD
node scripts/session-cost.mjs --help
```

Choisissez la vraie base de version de votre dépôt. La préparation résume l’historique localement. Voir les [scripts réutilisables](../../docs/workflows.md) pour les arguments, limites de sortie et vérifications.

<a name="configuration-and-refresh"></a>

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> Configuration et actualisation

Les hooks merge et rewrite de Husky lancent `scripts/after-pull.sh` pour actualiser les dépendances et compilations natives si nécessaire. Après un pull déjà à jour, lancez directement `sh scripts/after-pull.sh` si la configuration doit être réparée. Self-heal est facultatif. Chargez-le avec `/extension on self-heal` et examinez la confirmation avant la synchronisation de la configuration shell et des liens natifs.

| Paramètre | Effet |
| --- | --- |
| `PI_CODING_AGENT_DIR` | Répertoire de configuration de l’agent Pi |
| `SUPERBASH_BIN` | Remplace le binaire shell pour une exécution isolée |
| `PI_PIDX_BIN`, `PI_PIDX_MAX_INLINE` | Sélectionne le binaire d’index ou limite la sortie intégrée |
| `PI_SUBAGENT_MAX_CONCURRENT` | Limite de concurrence des agents |
| `PI_SUBAGENT_MAX_AUTO_RESUMES` | Limite les reprises transitoires des agents |
| `HANDOFF_TURN_LIMIT` | Fréquence en tours de la proposition de transfert |
| `PI_MANAGED_INSTALL_ROOT` | Localise les versions Pi gérées lors de la liaison des paquets hôtes |
| `PI_DASH_PORT` | Port local du tableau de bord |
| `PI_DASH_SESSIONS_DIR` | Répertoire de sessions indexé par le tableau de bord |
| `PI_DASH_SESSION_BUDGET` | Seuil d’alerte USD par session, zéro désactive les alertes |

Pi transmet l’identité de session et les informations du modèle aux commandes shell via `PI_SESSION_ID`, `PI_SESSION_FILE`, `PI_PROVIDER`, `PI_MODEL` et `PI_REASONING_LEVEL`. Le [guide des extensions](../../extensions/README.md) couvre les autres paramètres et règles par défaut.

<a name="how-you-can-help"></a>

### <img src="https://api.iconify.design/withicons-anime/handshake.svg" height="18" alt="" /> Comment contribuer

Lancez les contrôles hors ligne sur votre plateforme, signalez les échecs de configuration avec la sortie de `pidoc` ou proposez un test apparié avec vérification indépendante de la justesse. Les corrections de documentation et de compétences sont bienvenues. Voir [Contribution](../../CONTRIBUTING.md), le [code de conduite](../../CODE_OF_CONDUCT.md) et le [signalement de sécurité](../../SECURITY.md).

<a name="docs"></a>

### <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> Documentation

- [Outils natifs](../../docs/native-tools.md) et [exécution Superbash](../../docs/native/superbash.md)
- [Compétences](../../docs/skills.md), [rôles et invites des agents](../../docs/features.md)
- [Orchestration des sous-agents](../../docs/subagent-orchestration.md)
- [Règles de conception](../../rules/design-rules.md) et [compétence d’ingénierie du harnais](../../skills/harness-engineer/SKILL.md)
- [Développement](../../docs/development.md), [catalogue des extensions](../../extensions/README.md) et [journal des modifications](../../CHANGELOG.md)
- [Méthodes et résultats des mesures](../../docs/benchmarks.md)

<a name="verification"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> Vérification

Pour vérifier l’installation, voir le [démarrage rapide](#quick-start). Pour reproduire le contrôle de sortie shell sans inférence, voir la [première tâche](#first-task). La [vérification hors ligne](../../benchmark/README.md) liste les autres tests.

<a name="development"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Développement

```sh
npm run typecheck
npm run lint:agents
npm run doc:check
npm test
npm run dashboard:build
```

`npm run check` lance ces contrôles ensemble. `npm run doc:check` lance Docheck, le contrôle du budget de contexte et l’audit des invites. Pour Rust, utilisez `cargo test --manifest-path rust-tools/Cargo.toml --locked`. Le [guide de développement](../../docs/development.md) couvre l’espace de travail, les vérifications avant mise à niveau de Pi et les exigences des plateformes. Voir [Contribution](../../CONTRIBUTING.md) et la [licence MIT](../../LICENSE).

<a name="license"></a>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> Licence

[MIT](../../LICENSE) © nurmdrafi
