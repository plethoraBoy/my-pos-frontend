import type { Metadata, Viewport } from "next";
import { THEME_SCRIPT_FALLBACKS } from "@restaurant-pos/configuration";
import type { Locale } from "@restaurant-pos/shared";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import Script from "next/script";
import { notFound } from "next/navigation";
import { Urbanist, Noto_Sans_Tamil } from "next/font/google";
import LocaleProvider from "@/components/providers/LocaleProvider";
import ServiceWorkerRegister from "@/components/providers/ServiceWorkerRegister";
import { routing } from "@/i18n/routing";
import { COMPONENTS } from "@/lib/theme/componentRegistry";
import "../globals.css";

const urbanist = Urbanist({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans-runtime",
  display: "swap",
});

const notoTamil = Noto_Sans_Tamil({
  subsets: ["tamil"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-tamil-runtime",
  display: "swap",
});

const themeFallbacksJson = JSON.stringify(THEME_SCRIPT_FALLBACKS);

/** Explicit component overrides only; registry defaults must not be written here. */
const componentOverrideMetadata = Object.fromEntries(
  COMPONENTS.map((component) => [
    component.id,
    Object.fromEntries(
      component.properties
        .filter((property) => property.cssVar || property.attribute)
        .map((property) => [
          property.key,
          {
            cssVar: property.cssVar ?? null,
            attribute: property.attribute ?? null,
            type: property.type,
            unit: property.unit ?? null,
          },
        ])
    ),
  ])
);
const componentOverrideMetadataJson = JSON.stringify(componentOverrideMetadata);

type LocaleLayoutProps = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

const themeScript = `(function(){try{var p=localStorage.getItem("theme");var v=p==="light"||p==="dark"?p:(p==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):"light");var r=document.documentElement;r.setAttribute("data-theme",v);r.style.colorScheme=v;}catch(e){document.documentElement.setAttribute("data-theme","light");}})();`;

const themeBuilderScript = `(function(){try{
  var stored=localStorage.getItem("pos_theme_builder_v1");if(!stored)return;
  var c=JSON.parse(stored);if(!c||typeof c!=="object")return;
  var pref=localStorage.getItem("theme");var resolved=pref==="light"||pref==="dark"?pref:(pref==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):"light");
  var appearance=c.appearance;var mode=appearance==="light"||appearance==="dark"?appearance:resolved;
  var root=document.documentElement,style=root.style,fallbacks=${themeFallbacksJson};
  if(appearance==="light"||appearance==="dark"){root.setAttribute("data-theme",appearance);style.colorScheme=appearance;}
  function obj(v){return v&&typeof v==="object"&&!Array.isArray(v)?v:{};}
  function num(v,f){return typeof v==="number"&&isFinite(v)?v:f;}
  function hex(v,f){var s=typeof v==="string"?v.trim().toLowerCase():"";return /^#[0-9a-f]{6}$/.test(s)?s:f;}
  function rgba(v,a){v=hex(v,fallbacks.invalidColor);return "rgba("+parseInt(v.slice(1,3),16)+", "+parseInt(v.slice(3,5),16)+", "+parseInt(v.slice(5,7),16)+", "+Math.min(1,Math.max(0,a))+")";}
  function shift(v,a){v=hex(v,fallbacks.invalidColor);function ch(i){var n=Math.round(Math.min(255,Math.max(0,parseInt(v.slice(i,i+2),16)+a*255))).toString(16);return n.length<2?"0"+n:n;}return "#"+ch(1)+ch(3)+ch(5);}
  function contrast(v){v=hex(v,fallbacks.invalidColor);var r=parseInt(v.slice(1,3),16),g=parseInt(v.slice(3,5),16),b=parseInt(v.slice(5,7),16);return (0.2126*r+0.7152*g+0.0722*b)/255>0.6?fallbacks.contrastDark:fallbacks.contrastLight;}
  function kebab(v){return v.replace(/[A-Z]/g,function(l){return "-"+l.toLowerCase();});}
  function set(k,v){style.setProperty(k,String(v));}
  function px(k,v,f){set(k,num(v,f)+"px");}
  function raw(k,v,f){set(k,typeof v==="string"&&v?v:f);}
  var colors=obj(obj(c.colors)[mode]);
  var defaults=mode==="dark"?fallbacks.dark:fallbacks.light;
  function color(k){return hex(colors[k],defaults[k]||fallbacks.invalidColor);}
  ["background","foreground","card","surface","secondary","accent","primary","header","navigation","textSecondary","muted","border","divider","hover","active","focus","selection","link","buttonPrimary","buttonPrimaryText","buttonPrimaryHover","buttonSecondary","buttonSecondaryText","buttonSuccess","buttonDanger","buttonWarning","buttonOutline","buttonGhost","buttonBorder","buttonHover","buttonActive","buttonDisabled","cardBorder","cardTitle","cardDescription","sectionBackground","sectionBorder","sectionTitle","sectionSubtitle","sidebar","sidebarForeground","sidebarMuted","sidebarActive","sidebarBorder","sidebarIcon","sidebarIndicator","topbarText","searchBackground","searchBorder","inputBackground","inputText","inputPlaceholder","inputBorder","inputFocus","inputError","inputSuccess","tableHeader","tableHeaderText","tableBody","tableAlt","tableHover","tableBorder","modalBackground","backdrop","dropdownBackground","tooltipBackground","tooltipText","badgeSuccess","badgeWarning","badgeDanger","badgeInfo","badgeNeutral","icon","iconHover","iconActive"].forEach(function(k){set("--theme-"+kebab(k),color(k));});
  var alpha=Math.min(1,Math.max(0.4,num(c.cardOpacity,100)/100));
  var primary=color("primary");
  set("--background",rgba(color("background"),1));set("--foreground",color("foreground"));set("--card",rgba(color("card"),alpha));set("--surface",rgba(color("surface"),alpha));set("--secondary-surface",rgba(color("surface"),alpha));set("--divider",rgba(color("divider"),1));set("--border",rgba(color("border"),1));set("--primary",primary);set("--primary-hover",hex(colors.buttonPrimaryHover,"")||shift(primary,-0.08));set("--primary-light",rgba(color("accent"),0.55));set("--accent",rgba(color("accent"),0.75));set("--primary-contrast",contrast(primary));set("--muted",color("muted"));set("--subtle",rgba(color("muted"),0.75));
  set("--sidebar",color("sidebar"));set("--sidebar-foreground",color("sidebarForeground"));set("--sidebar-muted",color("sidebarMuted"));set("--sidebar-active",color("sidebarActive"));set("--sidebar-border",color("sidebarBorder"));
  var overlays=obj(c.overlays),sectionStyle=obj(c.sectionStyle),sections=obj(c.sections),badges=obj(c.badges),icons=obj(c.icons),layout=obj(c.layout),sidebar=obj(c.sidebar),header=obj(c.header),inputs=obj(c.inputs),tables=obj(c.tables),typography=obj(c.typography),buttons=obj(c.buttons),cards=obj(c.cards),mediaOverlay=obj(obj(c.designTokens).mediaOverlay);
  set("--overlay",rgba(color("backdrop"),num(overlays.backdropOpacity,58)/100));
  ["badgeSuccess","badgeWarning","badgeDanger","badgeInfo"].forEach(function(k,i){var v=color(k);set(["--success","--warning","--danger","--info"][i],v);set(["--success-bg","--warning-bg","--danger-bg","--info-bg"][i],rgba(v,0.12));});
  set("--theme-input-error",color("inputError"));set("--theme-input-success",color("inputSuccess"));set("--theme-table-header-bg",color("tableHeader"));set("--theme-table-header-fg",color("tableHeaderText"));set("--theme-table-body-bg",color("tableBody"));set("--theme-table-alt-bg",color("tableAlt"));set("--theme-table-hover-bg",color("tableHover"));set("--theme-table-border-color",color("tableBorder"));set("--theme-input-bg",color("inputBackground"));set("--theme-input-fg",color("inputText"));set("--theme-input-placeholder",color("inputPlaceholder"));set("--theme-input-border-color",color("inputBorder"));set("--theme-input-focus-color",color("inputFocus"));set("--theme-search-bg",color("searchBackground"));set("--theme-search-border",color("searchBorder"));set("--theme-topbar-color",color("topbarText"));set("--theme-header-bg",color("header"));set("--theme-navigation-bg",color("navigation"));set("--theme-modal-bg",color("modalBackground"));set("--theme-dropdown-bg",color("dropdownBackground"));set("--theme-tooltip-bg",color("tooltipBackground"));set("--theme-tooltip-fg",color("tooltipText"));set("--theme-badge-neutral",color("badgeNeutral"));set("--theme-card-border-color",color("cardBorder"));set("--theme-card-title-color",color("cardTitle"));set("--theme-card-description-color",color("cardDescription"));set("--theme-sidebar-icon-color",color("sidebarIcon"));set("--theme-sidebar-indicator-color",color("sidebarIndicator"));
  var sectionBg=sectionStyle.backgroundStyle==="card"?color("card"):sectionStyle.backgroundStyle==="transparent"?"transparent":color("sectionBackground");
  set("--theme-section-bg",sectionBg);set("--theme-section-border-color",color("sectionBorder"));set("--theme-section-title-color",color("sectionTitle"));set("--theme-section-subtitle-color",color("sectionSubtitle"));px("--theme-section-border-width",sectionStyle.borderWidth,1);px("--theme-section-title-size",sectionStyle.titleSize,16);px("--theme-section-subtitle-size",sectionStyle.subtitleSize,14);raw("--theme-section-align",sectionStyle.align,"left");raw("--theme-section-width",sectionStyle.width,"full");
  set("--theme-density-scale",c.density==="compact"?"0.85":c.density==="spacious"?"1.18":"1");
  var fonts={inter:'"Inter", system-ui, -apple-system, "Segoe UI", sans-serif',system:"system-ui, -apple-system, sans-serif",tamil:'"Noto Sans Tamil", "Inter", system-ui, sans-serif',serif:'Georgia, "Times New Roman", serif',mono:'"SFMono-Regular", Consolas, monospace'};
  raw("--theme-font-body",fonts[typography.bodyFont],fonts.inter);raw("--theme-font-heading",fonts[typography.headingFont],fonts.inter);px("--theme-font-size-base",typography.baseSize,14);["h1","h2","h3","h4","h5","h6"].forEach(function(k,i){px("--theme-font-size-"+k,typography[k],[26,22,18,16,14,12][i]);});px("--theme-font-size-body",typography.bodySize,14);px("--theme-font-size-small",typography.smallSize,12);set("--theme-font-weight",num(typography.weight,400));set("--theme-font-weight-heading",num(typography.headingWeight,600));set("--theme-line-height",num(typography.lineHeight,1.5));px("--theme-letter-spacing",typography.letterSpacing,0);raw("--theme-text-transform",typography.textTransform,"none");set("--theme-heading-color",color(typography.headingColorKey||"foreground"));set("--theme-paragraph-color",color(typography.paragraphColorKey||"textSecondary"));set("--theme-link-weight",num(typography.linkWeight,600));set("--theme-link-decoration",typography.linkUnderline?"underline":"none");
  px("--theme-card-padding",c.cardPadding,20);px("--theme-card-radius",c.cardRadius,14);px("--theme-card-border-width",cards.borderWidth,1);px("--theme-card-title-size",cards.titleSize,16);px("--theme-card-description-size",cards.descriptionSize,14);px("--theme-button-radius",c.buttonRadius,10);px("--theme-control-height",c.controlHeight,40);px("--theme-button-height",buttons.height,40);px("--theme-button-padding-x",buttons.paddingX,16);px("--theme-button-font-size",buttons.fontSize,14);set("--theme-button-font-weight",num(buttons.fontWeight,600));set("--theme-button-transition-ms",num(buttons.transitionMs,150)+"ms");px("--theme-button-icon-gap",buttons.iconGap,8);set("--theme-button-text-transform",buttons.uppercase?"uppercase":"none");set("--theme-button-shadow",buttons.shadow?"var(--shadow-sm-value)":"none");set("--theme-card-shadow",num(cards.elevation,1)>0?"var(--shadow-card-value)":"none");set("--theme-modal-shadow",overlays.modalShadow?"var(--shadow-lift-value)":"none");set("--theme-table-shadow",tables.shadow?"var(--shadow-sm-value)":"none");
  px("--theme-page-padding",layout.pagePadding,16);px("--theme-page-padding-lg",layout.pagePaddingLg,24);px("--theme-section-gap",layout.sectionGap,20);px("--theme-grid-gap",layout.gridGap,16);px("--theme-component-gap",layout.componentGap,8);px("--theme-vertical-rhythm",layout.verticalRhythm,20);px("--theme-content-max-width",layout.contentMaxWidth,1600);set("--theme-dashboard-columns",num(layout.dashboardColumns,6));px("--theme-sidebar-width",sidebar.width,264);px("--theme-sidebar-collapsed-width",sidebar.collapsedWidth,76);px("--theme-sidebar-item-height",sidebar.itemHeight,40);px("--theme-sidebar-item-gap",sidebar.itemGap,4);px("--theme-sidebar-icon-size",sidebar.iconSize,18);px("--theme-sidebar-logo-size",sidebar.logoSize,36);px("--theme-sidebar-border-width",sidebar.borderWidth,1);px("--theme-sidebar-indicator-width",sidebar.indicatorWidth,3);px("--theme-sidebar-nested-indent",sidebar.nestedIndent,16);set("--theme-sidebar-collapse-ms",num(sidebar.collapseAnimationMs,200)+"ms");px("--theme-sidebar-font-size",sidebar.typographySize,14);set("--theme-sidebar-font-weight",num(sidebar.typographyWeight,500));px("--theme-header-height",header.height,64);px("--theme-header-search-radius",header.searchRadius,10);px("--theme-header-icon-size",header.iconSize,18);px("--theme-header-action-gap",header.actionGap,8);px("--theme-header-profile-radius",header.profileRadius,999);
  px("--theme-input-radius",inputs.radius,10);px("--theme-input-height",inputs.height,40);px("--theme-input-padding-x",inputs.paddingX,12);px("--theme-label-size",inputs.labelSize,12);px("--theme-focus-ring-width",inputs.focusRingWidth,2);set("--theme-disabled-opacity",num(inputs.disabledOpacity,0.6));px("--theme-select-radius",inputs.selectRadius,10);px("--theme-checkbox-size",inputs.checkboxSize,16);px("--theme-switch-width",inputs.switchWidth,36);px("--theme-textarea-min-height",inputs.textareaMinHeight,96);
  px("--theme-table-header-size",tables.headerSize,12);px("--theme-table-cell-padding",tables.cellPadding,12);px("--theme-table-radius",tables.radius,10);px("--theme-table-border-width",tables.borderWidth,1);px("--theme-table-empty-padding",tables.emptyPadding,32);px("--theme-table-pagination-radius",tables.paginationRadius,10);px("--theme-table-sort-icon-size",tables.sortIconSize,14);
  px("--theme-modal-width",overlays.modalWidth,512);px("--theme-modal-radius",overlays.modalRadius,16);px("--theme-popup-radius",overlays.popupRadius,14);px("--theme-tooltip-radius",overlays.tooltipRadius,10);set("--theme-overlay-animation-ms",num(overlays.animationMs,200)+"ms");
  px("--theme-badge-radius",badges.radius,999);px("--theme-badge-padding-x",badges.paddingX,8);px("--theme-badge-padding-y",badges.paddingY,2);px("--theme-badge-font-size",badges.fontSize,12);px("--theme-notification-radius",badges.notificationRadius,16);raw("--theme-toast-position",badges.toastPosition,"bottom-right");raw("--theme-toast-animation",badges.toastAnimation,"slide");
  px("--theme-icon-size",icons.size,18);set("--theme-icon-stroke",num(icons.strokeWidth,1.8));px("--theme-icon-radius",icons.radius,10);set("--theme-icon-color",color("icon"));set("--theme-icon-hover-color",color(icons.hoverColorKey||"iconHover"));set("--theme-icon-active-color",color(icons.activeColorKey||"iconActive"));set("--theme-icon-background",icons.backgroundStyle==="primary"?color("primary"):icons.backgroundStyle==="surface"?color("surface"):"transparent");
  set("--theme-media-overlay-color",hex(mediaOverlay.color,fallbacks.mediaOverlay));set("--theme-media-overlay-opacity",mediaOverlay.enabled===false?0:num(mediaOverlay.opacity,45)/100);
  set("--theme-transition-speed",num(layout.transitionSpeed,150)+"ms");set("--theme-animation-intensity",num(layout.animationIntensity,100)/100);set("--theme-border-intensity",num(layout.borderIntensity,100)/100);px("--theme-blur-intensity",layout.blurIntensity,0);set("--theme-surface-elevation",num(layout.surfaceElevation,1));raw("--theme-background-texture",layout.backgroundTexture,"flat");raw("--theme-hover-animation",layout.hoverAnimation,"none");raw("--theme-page-transition",layout.pageTransition,"none");raw("--theme-scrollbar-style",layout.scrollbarStyle,"default");
  root.setAttribute("data-sidebar-position",layout.sidebarPosition||"left");root.setAttribute("data-density",c.density||"comfortable");root.setAttribute("data-appearance",appearance||"system");root.setAttribute("data-reduced-motion",layout.reducedMotion?"true":"false");root.setAttribute("data-focus-mode",layout.focusAccessibility?"true":"false");root.setAttribute("data-sticky-header",header.sticky===false?"false":"true");root.setAttribute("data-header-alignment",header.alignment||"end");root.setAttribute("data-toast-position",badges.toastPosition||"top-right");root.setAttribute("data-background-texture",layout.backgroundTexture||"flat");root.setAttribute("data-scrollbar-style",layout.scrollbarStyle||"default");root.setAttribute("data-hover-animation",layout.hoverAnimation||"none");root.setAttribute("data-page-transition",layout.pageTransition||"none");root.setAttribute("data-builder-appearance",appearance||"system");root.setAttribute("data-section-width",sectionStyle.width||"full");
  var shadowScale=num(layout.shadowIntensity,100)/100,names=["--shadow-card-value","--shadow-lift-value","--shadow-sm-value","--shadow-md-value","--shadow-lg-value"];
  if(c.showShadows!==false&&shadowScale>0){names.forEach(function(k){style.removeProperty(k);});if(shadowScale!==1){set(names[0],"0 1px 2px rgba(15,23,42,"+(0.05*shadowScale)+"), 0 8px 24px rgba(15,23,42,"+(0.06*shadowScale)+")");set(names[1],"0 12px 32px rgba(15,23,42,"+(0.12*shadowScale)+")");set(names[2],"0 1px 2px rgba(15,23,42,"+(0.06*shadowScale)+")");set(names[3],"0 6px 16px rgba(15,23,42,"+(0.09*shadowScale)+")");set(names[4],"0 12px 32px rgba(15,23,42,"+(0.12*shadowScale)+")");}}else{names.forEach(function(k){set(k,"none");});}
  var componentMeta=${componentOverrideMetadataJson},componentOverrides=obj(c.components);
  Object.keys(componentOverrides).forEach(function(id){var modes=obj(componentOverrides[id]),values=obj(modes[mode]),meta=obj(componentMeta[id]);Object.keys(values).forEach(function(key){var definition=obj(meta[key]),value=values[key],css;if(!definition.cssVar&&!definition.attribute)return;if(key==="shadow"){css=value==="none"?"none":"var(--shadow-"+value+"-value)";}else if(key==="animation"){css=value==="fade"?"studioFadeIn":value==="slide"?"studioSlideIn":"none";}else if(definition.type==="boolean"){css=value?"1":"0";}else if(typeof value==="number"){css=String(value)+(definition.unit||"");}else{css=String(value);}if(definition.cssVar)set(definition.cssVar,css);if(definition.attribute&&typeof value==="string")root.setAttribute(definition.attribute,value);});});
  var toastOverrides=obj(obj(obj(c.components).toast)[mode]),cardOverrides=obj(obj(obj(c.components).card)[mode]);
  root.setAttribute("data-toast-position",typeof toastOverrides.position==="string"?toastOverrides.position:badges.toastPosition||"top-right");
  root.setAttribute("data-card-hover-effect",typeof cardOverrides.hoverEffect==="string"?cardOverrides.hoverEffect:"none");
}catch(e){}})();`;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export const viewport: Viewport = {
  themeColor: "#10141A",
};

export async function generateMetadata({
  params,
}: LocaleLayoutProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const t = await getTranslations({ locale, namespace: "metadata" });
  return {
    title: {
      default: t("title"),
      template: `%s | ${t("title")}`,
    },
    description: t("description"),
    appleWebApp: { capable: true, title: "Skyview POS", statusBarStyle: "default" },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: LocaleLayoutProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  return (
    <html lang={locale} data-theme="light" suppressHydrationWarning>
      <head>
        <Script id="pos-theme-init" strategy="beforeInteractive">
          {themeScript + themeBuilderScript}
        </Script>
      </head>
      <body className={`app-shell ${urbanist.variable} ${notoTamil.variable}`}>
        <LocaleProvider initialLocale={locale as Locale}>{children}</LocaleProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
