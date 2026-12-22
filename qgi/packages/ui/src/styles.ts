/**
 * Feuille de style du composant, appliquée DANS le Shadow DOM par une feuille construite (`adoptedStyleSheets`) : rien n'est
 * posé sur le document, aucun élément <style> en ligne (compatible avec une CSP sans 'unsafe-inline' pour les styles).
 * Couleurs, rayons, polices : variables `--qgi-*` (theme.ts). Cibles de 44 px au moins, focus visible, mouvement réduit,
 * mise en page par requêtes de conteneur (largeur du composant, pas de la fenêtre).
 * L84 (revue mobile) : confinement `layout style` (sans `paint` : un débordement résiduel reste visible au lieu d'être rogné),
 * boîtes de la recherche guidée en `minmax(0,1fr)`, résultats en cartes sous 640 px, bordure des champs à 3:1 au moins.
 */
import { themeCss } from './theme.js'

const T = 'max(44px, var(--qgi-target, 44px))'

export const CSS = `
${themeCss()}
:host{display:block;contain:layout style;}
:host([hidden]){display:none;}
[hidden]{display:none !important;}
*,*::before,*::after{box-sizing:border-box;}
.qgi-root{container-type:inline-size;font-family:var(--qgi-font);color:var(--qgi-ink);background:var(--qgi-bg);line-height:1.45;font-size:1rem;padding:12px;border-radius:var(--qgi-radius);}
.qgi-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;}
.qgi-icon{flex:none;vertical-align:middle;}
.qgi-muted{color:var(--qgi-muted);}
.qgi-small{font-size:.875rem;}
.qgi-lead{font-weight:600;margin:.25rem 0 .5rem;}
.qgi-word{color:var(--qgi-muted);font-weight:600;}
button,input,select,textarea{font:inherit;color:inherit;}
button{cursor:pointer;}
button:disabled{cursor:not-allowed;opacity:.55;}
:focus-visible{outline:3px solid var(--qgi-focus);outline-offset:2px;}
input,select,textarea{min-height:${T};background:var(--qgi-bg);border:1px solid var(--qgi-border-strong);border-radius:calc(var(--qgi-radius) - 2px);padding:6px 10px;max-width:100%;}
textarea{min-height:auto;}
input[type=checkbox]{min-height:auto;width:20px;height:20px;accent-color:var(--qgi-accent);}
input[type=range]{accent-color:var(--qgi-accent);border:0;padding:0;background:transparent;}
.qgi-btn{display:inline-flex;align-items:center;gap:6px;min-height:${T};min-width:${T};padding:6px 12px;border:1px solid var(--qgi-border);border-radius:var(--qgi-radius);background:var(--qgi-surface);justify-content:center;}
.qgi-btn:hover:not(:disabled){background:var(--qgi-surface-2);}
.qgi-primary{background:var(--qgi-accent);color:var(--qgi-accent-ink);border-color:var(--qgi-accent);font-weight:600;}
.qgi-primary:hover:not(:disabled){background:var(--qgi-accent);filter:brightness(1.08);}
.qgi-ghost{background:transparent;}
.qgi-on{background:var(--qgi-accent-soft);border-color:var(--qgi-accent);}
.qgi-neg{color:var(--qgi-danger);border-color:var(--qgi-danger);}
.qgi-icon-btn{display:inline-flex;align-items:center;justify-content:center;min-width:${T};min-height:${T};border:1px solid transparent;border-radius:var(--qgi-radius);background:transparent;}
.qgi-icon-btn:hover:not(:disabled){background:var(--qgi-surface-2);}
.qgi-head{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:flex-end;justify-content:space-between;margin-bottom:8px;}
.qgi-tabs{display:flex;gap:4px;border-bottom:1px solid var(--qgi-border);flex:1 1 auto;min-width:0;}
.qgi-tab{display:inline-flex;align-items:center;gap:6px;min-height:${T};padding:6px 14px;border:1px solid transparent;border-bottom:0;border-radius:var(--qgi-radius) var(--qgi-radius) 0 0;background:transparent;color:var(--qgi-muted);margin-bottom:-1px;}
.qgi-tab-short{display:none;}
.qgi-tab[aria-selected=true]{color:var(--qgi-ink);background:var(--qgi-bg);border-color:var(--qgi-border);font-weight:600;box-shadow:inset 0 3px 0 var(--qgi-accent);}
.qgi-field{display:inline-flex;flex-direction:column;gap:2px;min-width:0;max-width:100%;}
.qgi-field>span,.qgi-field>label{font-size:.875rem;color:var(--qgi-muted);}
.qgi-check{display:inline-flex;align-items:center;gap:8px;min-height:${T};cursor:pointer;}
.qgi-panel{padding-top:4px;}
.qgi-init{max-width:34rem;margin:24px auto;}
.qgi-init-title{font-size:1.25rem;font-weight:650;margin:0 0 4px;}
.qgi-init-bar{appearance:none;width:100%;height:8px;border:0;border-radius:4px;overflow:hidden;background:var(--qgi-surface-2);margin:12px 0 16px;display:block;}
.qgi-init-bar::-webkit-progress-bar{background:var(--qgi-surface-2);}
.qgi-init-bar::-webkit-progress-value{background:var(--qgi-accent);border-radius:4px;transition:inline-size .2s;}
.qgi-init-bar::-moz-progress-bar{background:var(--qgi-accent);}
.qgi-init-steps{list-style:none;margin:0;padding:0;display:grid;gap:10px;}
.qgi-init-steps li{display:flex;gap:10px;align-items:center;}
.qgi-init-steps li[data-state=next]{color:var(--qgi-muted);}
.qgi-init-steps li[data-state=now]{font-weight:600;}
.qgi-init-mark{flex:none;width:20px;height:20px;border-radius:50%;border:2px solid var(--qgi-border-strong);display:grid;place-items:center;font-size:12px;line-height:1;}
li[data-state=done] .qgi-init-mark{background:var(--qgi-accent);border-color:var(--qgi-accent);color:var(--qgi-accent-ink);}
li[data-state=now] .qgi-init-mark{border-color:var(--qgi-accent);border-width:6px;}
.qgi-source{margin-top:16px;border-top:1px solid var(--qgi-border);color:var(--qgi-muted);font-size:.875rem;}
.qgi-source>summary{min-height:${T};display:flex;align-items:center;cursor:pointer;}
.qgi-source>summary::before{content:'▸';margin-right:8px;}
.qgi-source[open]>summary::before{content:'▾';}
.qgi-source-body p{margin:0 0 6px;}
.qgi-source-body ul{margin:0 0 10px;padding-left:1.25rem;}
@media (prefers-reduced-motion: reduce){.qgi-init-bar::-webkit-progress-value{transition:none;}}
.qgi-bar{display:flex;gap:8px;align-items:stretch;}
.qgi-combo{position:relative;flex:1 1 auto;display:flex;align-items:center;}
.qgi-combo>.qgi-icon{position:absolute;left:10px;color:var(--qgi-muted);pointer-events:none;}
.qgi-input{width:100%;padding-left:36px;}
.qgi-sugg{position:absolute;z-index:5;top:calc(100% + 4px);left:0;right:0;margin:0;padding:4px;list-style:none;background:var(--qgi-bg);border:1px solid var(--qgi-border);border-radius:var(--qgi-radius);box-shadow:0 8px 24px rgb(0 0 0 / .18);max-height:min(320px, 40dvh);overflow:auto;}
.qgi-sugg.qgi-sugg-up{top:auto;bottom:calc(100% + 4px);}
.qgi-opt{display:flex;align-items:center;gap:8px;min-height:${T};padding:4px 8px;border-radius:calc(var(--qgi-radius) - 2px);cursor:pointer;}
.qgi-opt[aria-selected=true]{background:var(--qgi-accent-soft);outline:2px solid var(--qgi-accent);outline-offset:-2px;}
.qgi-opt-label{flex:1 1 auto;}
.qgi-opt-match,.qgi-opt-kind{font-size:.8rem;color:var(--qgi-muted);}
.qgi-opts{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin:8px 0;}
.qgi-range{display:inline-flex;align-items:center;gap:8px;}
.qgi-off{opacity:.6;}
.qgi-reading{line-height:2.2;margin:.5rem 0;}
.qgi-tok-on{outline:2px solid var(--qgi-focus);outline-offset:1px;}
.qgi-tok-detail{margin:0 0 .25rem;}
.qgi-reading-line{display:flex;align-items:center;gap:4px;}
.qgi-reading-line .qgi-reading{min-width:0;}
.qgi-legend-btn{flex:none;color:var(--qgi-muted);}
.qgi-legend{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;font-size:.875rem;margin:0 0 8px;}
.qgi-legend[hidden]{display:none;}
.qgi-legend-tap{flex-basis:100%;}
@media (hover: hover) and (pointer: fine){.qgi-legend-tap{display:none;}}
@media (pointer: coarse){.qgi-kbd-help{display:none;}}
.qgi-jump{justify-content:flex-start;width:100%;}
.qgi-tok{border-radius:4px;padding:2px 4px;color:var(--qgi-ink);background:transparent;border-bottom:2px solid transparent;}
.qgi-r-class{background:var(--qgi-role-class);border-bottom-style:solid;border-bottom-color:currentColor;}
.qgi-r-relation{background:var(--qgi-role-relation);border-bottom-style:dashed;border-bottom-color:currentColor;}
.qgi-r-attribute{background:var(--qgi-role-attribute);border-bottom-style:dotted;border-bottom-color:currentColor;}
.qgi-r-value,.qgi-r-number,.qgi-r-text{background:var(--qgi-role-value);}
.qgi-ind{border-bottom-style:double;border-bottom-color:currentColor;border-bottom-width:3px;}
.qgi-r-unknown{background:var(--qgi-role-unknown);text-decoration:underline wavy var(--qgi-danger);}
.qgi-r-stop,.qgi-r-operator{color:var(--qgi-muted);}
.qgi-notice{display:flex;gap:8px;align-items:flex-start;padding:8px 12px;border:1px solid var(--qgi-border);border-left-width:4px;border-radius:var(--qgi-radius);background:var(--qgi-surface);margin:8px 0;}
.qgi-notice p{margin:0;}
.qgi-error{border-left-color:var(--qgi-danger);}
.qgi-error>.qgi-icon{color:var(--qgi-danger);}
.qgi-warn{border-left-color:var(--qgi-warn);}
.qgi-notes{margin:.25rem 0;padding-left:1.25rem;color:var(--qgi-muted);}
.qgi-notes.qgi-warn{color:var(--qgi-ink);}
.qgi-unmatched,.qgi-try{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:.25rem 0;}
.qgi-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;}
.qgi-chip{display:inline-flex;align-items:center;gap:6px;min-height:${T};padding:4px 12px;border:1px solid var(--qgi-border);border-radius:999px;background:var(--qgi-surface);}
.qgi-chip-2{flex-direction:column;align-items:flex-start;gap:0;line-height:1.25;padding-top:4px;padding-bottom:4px;border-radius:calc(var(--qgi-radius) + 4px);}
.qgi-chip-sub{font-family:var(--qgi-font-mono);font-size:.8rem;color:var(--qgi-muted);font-weight:400;overflow-wrap:anywhere;}
.qgi-chip[aria-pressed=true]{background:var(--qgi-accent-soft);border-color:var(--qgi-accent);font-weight:600;}
.qgi-static{cursor:default;min-height:auto;padding:2px 10px;}
.qgi-strong{font-weight:600;}
.qgi-out{display:grid;gap:6px;margin:8px 0;}
.qgi-fold{border:1px solid var(--qgi-border);border-radius:var(--qgi-radius);background:var(--qgi-surface);}
.qgi-fold>summary{display:flex;align-items:center;gap:8px;min-height:${T};padding:4px 12px;cursor:pointer;list-style:none;}
.qgi-fold>summary::-webkit-details-marker{display:none;}
.qgi-fold>summary>.qgi-icon:first-child{transition:transform .15s ease;}
.qgi-fold[open]>summary>.qgi-icon:first-child{transform:rotate(90deg);}
.qgi-fold-body{padding:8px 12px 12px;border-top:1px solid var(--qgi-border);background:var(--qgi-bg);border-radius:0 0 var(--qgi-radius) var(--qgi-radius);}
.qgi-out-tools,.qgi-res-tools,.qgi-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:6px 0;}
.qgi-code{display:block;width:100%;font-family:var(--qgi-font-mono);font-size:var(--qgi-cfs, .85rem);white-space:pre;overflow:auto;background:var(--qgi-surface);border:1px solid var(--qgi-border);border-radius:calc(var(--qgi-radius) - 2px);padding:8px;margin:0;resize:vertical;}
.qgi-editor{min-height:12rem;border-color:var(--qgi-border-strong);}
.qgi-code-out{max-height:20rem;resize:none;}
.qgi-results{margin-top:8px;}
.qgi-status{min-height:1.5em;color:var(--qgi-muted);font-size:.9rem;}
.qgi-table-wrap{overflow:auto;max-height:60vh;max-width:100%;border:1px solid var(--qgi-border);border-radius:var(--qgi-radius);}
.qgi-table{border-collapse:collapse;min-width:100%;font-size:.9rem;}
.qgi-table th,.qgi-table td{text-align:left;padding:6px 10px;border-bottom:1px solid var(--qgi-border);vertical-align:top;min-width:8rem;max-width:28rem;overflow-wrap:break-word;}
.qgi-table td.qgi-c-uri{overflow-wrap:anywhere;}
.qgi-cards-wrap{display:grid;gap:8px;}
.qgi-cards{list-style:none;margin:0;padding:0;display:grid;gap:8px;}
.qgi-card{border:1px solid var(--qgi-border);border-radius:var(--qgi-radius);background:var(--qgi-surface);padding:8px 10px;min-width:0;}
.qgi-card dl{margin:0;display:grid;gap:4px;}
.qgi-card-row{display:grid;grid-template-columns:minmax(0,7.5rem) minmax(0,1fr);gap:8px;}
.qgi-card dt{color:var(--qgi-muted);font-size:.85rem;overflow-wrap:anywhere;}
.qgi-card dd{margin:0;overflow-wrap:anywhere;min-width:0;}
.qgi-table th{position:sticky;top:0;background:var(--qgi-surface);font-weight:600;}
.qgi-table tbody tr:nth-child(even){background:var(--qgi-surface);}
.qgi-c-uri{font-family:var(--qgi-font-mono);font-size:.85rem;}
.qgi-ask{font-size:1.25rem;font-weight:600;}
.qgi-root-pick{display:grid;gap:8px;margin:8px 0;}
.qgi-rootline{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:4px 0 10px;}
.qgi-rootline>.qgi-root-pick{flex-basis:100%;}
.qgi-box{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;padding:8px;border:1px solid var(--qgi-border);border-radius:var(--qgi-radius);background:var(--qgi-surface);}
.qgi-box .qgi-box{background:var(--qgi-bg);}
.qgi-op{justify-self:start;min-height:${T};min-width:${T};padding:4px 14px;border-radius:999px;border:1px dashed var(--qgi-border);background:var(--qgi-bg);font-weight:700;letter-spacing:.04em;}
.qgi-op-or{border-style:solid;border-color:var(--qgi-warn);color:var(--qgi-warn);}
.qgi-op-and{color:var(--qgi-accent);border-color:var(--qgi-accent);}
.qgi-filter,.qgi-related-hd{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;min-width:0;}
.qgi-box>*,.qgi-group>*,.qgi-related>*,.qgi-filter>*,.qgi-related-hd>*{min-width:0;}
.qgi-filter input,.qgi-filter select,.qgi-filter textarea{flex:1 1 8rem;min-width:0;}
.qgi-path{min-width:0;overflow-wrap:anywhere;}
.qgi-filter{padding:6px;border-radius:calc(var(--qgi-radius) - 2px);background:var(--qgi-bg);border:1px solid var(--qgi-border);}
.qgi-idle{border-style:dashed;}
.qgi-negated{border-color:var(--qgi-danger);}
.qgi-attr{font-weight:600;}
.qgi-tools{display:inline-flex;flex-wrap:wrap;gap:2px;margin-left:auto;}
.qgi-related{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;padding:6px;border:1px solid var(--qgi-border);border-left:4px solid var(--qgi-accent);border-radius:calc(var(--qgi-radius) - 2px);background:var(--qgi-bg);}
.qgi-related.qgi-negated{border-left-color:var(--qgi-danger);}
.qgi-group{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;padding:6px;border:1px dashed var(--qgi-muted);border-radius:calc(var(--qgi-radius) - 2px);background:var(--qgi-bg);}
.qgi-group.qgi-negated{border-color:var(--qgi-danger);}
.qgi-filter .qgi-checklist .qgi-check input{flex:none;min-width:0;width:20px;}
.qgi-filter .qgi-checklist .qgi-check span{overflow-wrap:anywhere;}
.qgi-root-pick h4{margin:14px 0 6px;font-size:.95rem;}
.qgi-out h4{margin:4px 0 8px;font-size:.95rem;}
.qgi-checklist{display:grid;grid-template-columns:repeat(auto-fill,minmax(8.5rem,1fr));flex:1 1 100%;gap:0 12px;max-height:12rem;overflow:auto;}
.qgi-path{display:inline-flex;flex-wrap:wrap;gap:4px;align-items:center;}
.qgi-edge{display:inline-flex;align-items:center;gap:2px;font-style:italic;}
.qgi-add-ops{display:flex;flex-wrap:wrap;gap:6px;align-items:center;}
.qgi-addpanel{display:grid;gap:8px;padding:8px;border:1px solid var(--qgi-accent);border-radius:var(--qgi-radius);background:var(--qgi-bg);}
.qgi-add-cols{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
.qgi-add-cols h4,.qgi-pq-group h4{margin:.25rem 0;font-size:.9rem;color:var(--qgi-muted);}
.qgi-item{display:flex;width:100%;align-items:center;gap:8px;min-height:${T};padding:4px 8px;border:1px solid transparent;border-radius:calc(var(--qgi-radius) - 2px);background:transparent;text-align:left;}
.qgi-item:hover{background:var(--qgi-surface-2);}
.qgi-item-l{flex:1 1 auto;}
.qgi-cols{margin-top:12px;border-top:4px solid var(--qgi-accent);padding-top:4px;}
.qgi-cols-hd{margin:0;font-size:1rem;}
.qgi-cols-toggle{display:flex;align-items:center;gap:8px;width:100%;min-height:${T};padding:4px 8px;border:0;background:transparent;text-align:left;font-weight:600;}
.qgi-cols-bd{display:grid;gap:8px;padding:8px 0;}
.qgi-shown{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none;}
.qgi-shown>li{display:inline-flex;align-items:center;gap:2px;padding-left:10px;border:1px solid var(--qgi-border);border-radius:999px;background:var(--qgi-surface);}
.qgi-col-pick{display:flex;flex-wrap:wrap;gap:4px 16px;border:1px solid var(--qgi-border);border-radius:var(--qgi-radius);padding:6px 10px;margin:0;}
.qgi-col-pick>legend{font-weight:600;padding:0 4px;}
.qgi-cols-opts{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:flex-end;}
.qgi-predefined{margin-bottom:8px;}
.qgi-pq-form{display:grid;gap:8px;max-width:40rem;margin-top:8px;}
.qgi-pq-form>.qgi-lead,.qgi-pq-form>.qgi-muted{margin:0;}
.qgi-library{margin-bottom:8px;}
.qgi-lib-form{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin:6px 0;}
.qgi-lib-form input{flex:1 1 12rem;min-width:0;}
.qgi-lib-list{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:4px;}
.qgi-lib-list>li{display:flex;flex-wrap:wrap;align-items:center;gap:4px;border:1px solid var(--qgi-border);border-radius:calc(var(--qgi-radius) - 2px);background:var(--qgi-surface);padding:2px 4px;}
.qgi-lib-list>li.qgi-on{border-color:var(--qgi-accent);box-shadow:inset 3px 0 0 var(--qgi-accent);}
.qgi-lib-main{flex:1 1 14rem;min-width:0;}
.qgi-lib-main .qgi-item-l{overflow-wrap:anywhere;}
.qgi-lib-desc{flex-basis:100%;margin:0 8px 4px;}
.qgi-danger{background:var(--qgi-danger);color:var(--qgi-bg);border-color:var(--qgi-danger);font-weight:600;}
.qgi-badge{display:inline-flex;align-items:center;min-height:28px;padding:2px 10px;border:1px solid var(--qgi-ok);color:var(--qgi-ok);border-radius:999px;font-size:.85rem;font-weight:600;}
.qgi-badge.qgi-warn{border-color:var(--qgi-warn);color:var(--qgi-warn);}
.qgi-subtabs{flex:0 1 auto;border-bottom:1px solid var(--qgi-border);margin-right:auto;}
.qgi-host-panel{display:grid;gap:8px;padding-top:8px;}
.qgi-host-panel pre{max-height:24rem;}
.qgi-res-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;justify-content:flex-end;margin-bottom:6px;}
.qgi-kept{border-left-color:var(--qgi-muted);}
.qgi-proposed{display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;flex-basis:100%;}
.qgi-cm{display:block;min-width:0;}
.qgi-cm .cm-editor{min-height:12rem;}
.qgi-graph{display:grid;gap:6px;}
.qgi-graph-wrap{overflow:auto;max-height:60vh;border:1px solid var(--qgi-border);border-radius:var(--qgi-radius);background:var(--qgi-bg);}
.qgi-graph-svg{display:block;font-size:12px;}
.qgi-graph-svg text{fill:var(--qgi-ink);}
.qgi-g-col{fill:var(--qgi-muted);font-weight:600;}
.qgi-graph-svg .qgi-g-col{fill:var(--qgi-muted);}
.qgi-g-edge{stroke:var(--qgi-muted);stroke-width:1.5;}
.qgi-g-node rect{fill:var(--qgi-surface);stroke:var(--qgi-accent);stroke-width:1.5;}
.qgi-g-c1 rect{stroke:var(--qgi-focus);}
.qgi-g-c2 rect{stroke:var(--qgi-warn);}
.qgi-g-c3 rect{stroke:var(--qgi-danger);}
.qgi-guess{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;justify-items:start;padding-top:8px;overflow-wrap:anywhere;}
.qgi-guess>.qgi-notice,.qgi-guess>.qgi-fold,.qgi-guess>.qgi-out,.qgi-guess>div[aria-live],.qgi-guess-cands{justify-self:stretch;}
.qgi-guess p{margin:0;}
.qgi-guess-start{display:grid;gap:10px;justify-items:start;max-width:36rem;}
.qgi-guess-start progress{width:100%;accent-color:var(--qgi-accent);}
.qgi-guess-intro{display:flex;gap:10px;align-items:flex-start;}
.qgi-guess-q{padding:12px 14px;border:1px solid var(--qgi-border);border-left:4px solid var(--qgi-accent);border-radius:var(--qgi-radius);background:var(--qgi-surface);}
.qgi-guess-q p{font-size:1.2rem;font-weight:600;}
.qgi-guess-said{font-weight:600;}
.qgi-guess-btns,.qgi-guess-nav,.qgi-guess-chg{display:flex;flex-wrap:wrap;gap:8px;max-width:100%;}
.qgi-guess-btns>.qgi-btn{min-width:7rem;min-height:max(52px, var(--qgi-target, 44px));}
.qgi-guess kbd{font:inherit;font-size:.75rem;border:1px solid currentColor;border-radius:4px;padding:0 5px;opacity:.8;}
.qgi-guess-nav .qgi-icon{flex:none;}
[data-testid=qgi-guess-back]>.qgi-icon{transform:scaleX(-1);}
.qgi-guess-thread{display:grid;gap:8px;margin:0;padding:8px 12px 8px 2rem;}
.qgi-guess-thread li:last-child{border-bottom:0;}
.qgi-guess-thread li{padding:4px 0;border-bottom:1px solid var(--qgi-border);}
.qgi-guess-thread li.qgi-negated{border-bottom:2px solid var(--qgi-danger);}
.qgi-guess-tq{margin-right:8px;}
.qgi-guess-chg{margin-top:4px;gap:4px;}
.qgi-guess>.qgi-out{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;justify-items:start;}
.qgi-guess>.qgi-out>.qgi-fold{justify-self:stretch;min-width:0;}
.qgi-compact .qgi-btn,.qgi-compact .qgi-tab{padding-top:4px;padding-bottom:4px;}
@container (max-width: 640px){
  .qgi-bar{flex-direction:column;}
  .qgi-box,.qgi-group,.qgi-related{padding:4px;}
  .qgi-box .qgi-box{border-top:0;border-right:0;border-bottom:0;border-radius:0;padding:2px 0 2px 6px;}
  .qgi-group,.qgi-related{border-top:0;border-right:0;border-bottom:0;border-radius:0;}
  .qgi-filter{padding:4px;}
  .qgi-table-wrap{max-height:none;}
  .qgi-free{--qgi-cfs:max(16px, .85rem);}
  .qgi-guided>.qgi-actions{position:sticky;bottom:0;z-index:4;margin:8px -4px 0;padding:8px 4px calc(8px + env(safe-area-inset-bottom, 0px));background:var(--qgi-bg);border-top:1px solid var(--qgi-border);}
  .qgi-guided>.qgi-actions>.qgi-primary{flex:1 1 auto;min-height:max(52px, var(--qgi-target, 44px));}
  .qgi-add-cols{grid-template-columns:1fr;}
  .qgi-tools{margin-left:0;}
  .qgi-tab{flex:1 1 0;min-width:0;justify-content:center;padding:6px 6px;gap:4px;}
  .qgi-tab>span{font-size:.875rem;overflow-wrap:break-word;}
  .qgi-tab>.qgi-icon{display:none;}
  .qgi-head{flex-direction:column;align-items:stretch;}
  .qgi-field select,.qgi-field input{width:100%;}
  .qgi-guess-start,.qgi-guess-start>.qgi-field{justify-self:stretch;width:100%;}
  .qgi-guess-btns{justify-self:stretch;display:grid;grid-template-columns:1fr 1fr;}
  .qgi-guess-btns>.qgi-btn{min-width:0;}
  .qgi-guess-btns>.qgi-btn:last-child{grid-column:1 / -1;}
}
@container (max-width: 400px){
  .qgi-tab-long{display:none;}
  .qgi-tab-short{display:inline;}
}
@media (prefers-reduced-motion: reduce){*,*::before,*::after{transition:none !important;animation:none !important;scroll-behavior:auto !important;}}
@media (forced-colors: active){.qgi-tok,.qgi-op,.qgi-chip{border:1px solid CanvasText;}}
`
