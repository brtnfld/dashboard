/** GLOBALS */
// GiHub Data Directory
var ghDataDir = '../explore/github-data';
// Global chart standards
var stdTotalWidth = 500,
  stdTotalHeight = 400;
var stdMargin = { top: 40, right: 40, bottom: 40, left: 40 },
  stdWidth = stdTotalWidth - stdMargin.left - stdMargin.right,
  stdHeight = stdTotalHeight - stdMargin.top - stdMargin.bottom,
  stdMaxBuffer = 1.07;
var stdDotRadius = 4,
  stdLgndDotRadius = 5,
  stdLgndSpacing = 20;

/** ELEMENTS */

const HIDDEN_CLASS = 'hidden';

const REPO_SECTION_ELEMENT = document.getElementById('repositories');
const ELEMENT_LETTER_JUMP = document.getElementById('letter-jump');
const ELEMENT_PAGINATION = document.getElementById('catalog-pagination');
const REPO_HEADER_ELEMENT = document.getElementById('category-header');
const ELEMENT_WELCOME_TEXT = document.getElementById('welcome-text');

const ELEMENT_SEARCH = document.getElementById('searchText');

const ELEMENT_SINGLE_REPO_TARGET = document.getElementById('catalog-repo-single');

const ELEMENTS_ONLY_LIST = document.querySelectorAll('.catalog-list-only');
const ELEMENTS_ONLY_SINGLE_REPO = document.querySelectorAll('.catalog-single-only');

/** STATE VARIABLES */

let searchTimeout;
/** How long typing must pause before the list is filtered again. */
const SEARCH_DELAY_MS = 150;
/**
 * Value of the text field which is visible on the category list view.
 */
let filterText = '';
/**
 * Value of the dropdown which is visible on the category list view.
 */
let orderProp = 'name';

/**
 * Value of the published checkbox. Use check setting to avoid Firefox unchecking on reload.
 */
let publishedOnly = document.getElementById('publishedOnly').checked;
/**
 * Index of the active category from the catData array, relevant for showing visible repositories on the category list view.
 *
 * This value will also be tracked in the URL, but as the category's "urlParam".
 */
let selectedCategoryIndex = 0;
/**
 * Value of the visible repository. Also gets tracked in the URL.
 *
 * If this is an empty string or nullish - show category list view. Otherwise, show repository detail view
 */
let visibleRepo = '';
/**
 * category data which gets populated from an initial fetch. the first item is a hardcoded value meant to represent no filter
 */
const catData = [
  {
    title: 'ALL SOFTWARE',
    icon: {
      path: '/assets/images/categories/catalog.svg', // don't use baseUrl here, we'll add it in the src of the img tag
      alt: 'All Software',
    },
    description: {
      short: `Browse all ${window.config.labName} open source projects`,
      long: '',
    },
    displayTitle: 'All Software',
    urlParam: 'all',
    topics: [],
  },
];
/**
 * Every repository the catalog lists, as built by toListItem(). Empty until
 * the index has loaded.
 */
let allRepos = [];
/**
 * Page of the filtered, sorted list being shown, counted from 1.
 */
let currentPage = 1;
/**
 * Repositories per page, from the page-size dropdown.
 */
let pageSize = Number(document.getElementById('pageSize').value) || 50;
/**
 * flag which will permanently be set to "true" once user visits category list page
 */
let hasUserVisitedCategoryListPageYet = false;

/////////////////////////////////////////////////////////
//////////// UTIL FUNCTIONS ////////////////////////////
/////////////////////////////////////////////////////////

/**
 *
 * @param {String} str provided string
 * @returns string with first character of each word capitalized
 */
function titleCase(str) {
  return str
    .toLowerCase()
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

//check if repo is tagged as one of the categories
function containsTopics(catTopics, repoTopics) {
  if (!catTopics.length) return true;
  for (let i = 0; i < catTopics.length; i++) {
    if (repoTopics.includes(catTopics[i])) {
      return true;
    }
  }
  return false;
}

/**
 * repo.owner from intReposInfo.json is a GitHub-style {login, avatarUrl}
 * object for GitHub repos, but a plain login string for GitLab repos (see
 * the GitLab-support collector) -- normalize to the login string so callers
 * don't have to know which host a repo came from.
 * @param {Object|string} owner repo.owner as it appears in intReposInfo.json
 * @returns {string}
 */
function ownerLogin(owner) {
  return typeof owner === 'string' ? owner : owner.login;
}

/**
 * Build a link to the repo owner's profile on whichever host the repo
 * actually lives on (GitHub, GitLab, gitlab.kitware.com, ...) instead of
 * assuming github.com.
 * @param {Object} repo repo property from intReposInfo.json
 * @returns {string}
 */
function ownerProfileUrl(repo) {
  const login = ownerLogin(repo.owner);
  try {
    const repoUrl = new URL(repo.url);
    return `${repoUrl.protocol}//${repoUrl.host}/${login}`;
  } catch (e) {
    return `https://github.com/${login}`;
  }
}

//////////////////////////////////////////////////////////
///////////////// REPO DETAIL FUNCTIONS //////////////////
//////////////////////////////////////////////////////////

/**
 * @param {string|null|undefined} queryParam parameter which may have been decoded from URL query parameter (or may not exist)
 */
function renderSingleRepoError(queryParam) {
  ELEMENT_SINGLE_REPO_TARGET.innerHTML = `
    <h2><span class="fa fa-exclamation-circle"></span> Whoops...</h2>
    <p>${
      queryParam ? `The repository ${queryParam} is not in our catalog.` : 'No repository specified in the URL (i.e. "?category=&repo=").'
    }</p>
  `;
}

/**
 * Link to the Spack page for the package built from this repository, which
 * is often not named after it (SCOREC/core is Spack's pumi). spackPackage
 * is null when Spack has no package for the repository, so there is no
 * link; data without spackPackage falls back to the repository's name.
 * @param {Object} repo catalog entry
 */
function spackDependenciesLink(repo) {
  const pkg = 'spackPackage' in repo ? repo.spackPackage : repo.name;
  if (!pkg) {
    return '';
  }
  return `<a href="/dashboard/explore/spack-dependencies/?package=${encodeURIComponent(pkg)}" title="View Spack Dependencies">
        <span class="fa fa-pie-chart"></span>
      </a>`;
}

/**
 * @param {Object} repo repo property from intReposInfo.json
 */
function renderSingleRepoHTML(repo) {
  ELEMENT_SINGLE_REPO_TARGET.innerHTML = `
    <h2 class="page-header text-center">
      <a class="title" href="${repo.url}" title="View Project on GitHub">${sanitizeHTML(repo.name)}</a>
      <br />
      <a class="subtitle" href="${ownerProfileUrl(repo)}" title="View Owner">
        <span class="fa fa-user-circle"></span>${ownerLogin(repo.owner)}
      </a>
      ${
        repo.primaryLanguage
          ? `
        <span class="subtitle" title="Primary Language">
          <span class="fa fa-code"></span>
          ${repo.primaryLanguage.name}
        </span>
      `
          : ''
      }
      ${
        repo.licenseInfo && repo.licenseInfo.spdxId !== 'NOASSERTION'
          ? `
        <a
          class="subtitle"
          href="${repo.licenseInfo.url}"
          title="${repo.licenseInfo.name}"
        >
          <span class="fa fa-balance-scale"></span>
          ${repo.licenseInfo.spdxId}
        </a>
      `
          : ''
      }
    </h2>

    <p class="stats text-center">
      <a href="${repo.url}"> <span class="fa fa-github"></span>GitHub Page </a>

      ${
        repo.cdash
          ? `
          <a href="${repo.cdash}"> <img src="${window.config.baseUrl}/assets/images/logos/cdash.svg" class="cdash-icon" alt="">CDash Dashboard </a>
          ${
            repo.clangTidyMetrics
              ? `<a href="${window.config.baseUrl}/explore/project-metrics/metrics/?repo=${encodeURIComponent(repo.nameWithOwner)}"> <span class="fa fa-bar-chart"></span>Code Complexity Metrics </a>`
              : ''
          }
      `
          : ''
      }

      ${
        repo.homepageUrl
          ? `
        <a href="${repo.homepageUrl}"> <span class="fa fa-globe"></span>Project Website </a>
      `
          : ''
      }
    </p>
    ${
      repo.description
        ? `
      <blockquote cite="${repo.url}"> ${sanitizeHTML(repo.description)} </blockquote>
    `
        : ''
    }

    <div class="text-center">
      <div id="metrics-section"></div>
    </div>
  `;
}

/**
 *
 * @param {string} queryParam parameter which was decoded from URL query parameter
 */
function renderSingleRepo(queryParam) {
  fetchRepoInfo(queryParam)
    .then((repo) => {
      if (repo) {
        const hasClangTidyMetrics = !!repo.clangTidyMetrics;
        fetchMetrics(queryParam).then((metricsData) => {
          const showRepo = () => {
            renderSingleRepoHTML(repo);
            renderEcosystemMetrics(metricsData, queryParam, hasClangTidyMetrics);
          };
          // metrics.json carries the package's metrics_data catalog entry as
          // `metadata`. Only an explicit `published: false` asks for a
          // password, so packages without that entry stay visible.
          const metadata = (metricsData && metricsData.metadata) || {};
          if (metadata.published === false && !isUnlocked(queryParam, metadata.password_sha256)) {
            renderWithPassword(queryParam, metadata.password_sha256, showRepo);
          } else {
            showRepo();
          }
        });
      } else {
        renderSingleRepoError(queryParam);
      }
    });
}

/**
 * Fetch one repository's record from repos/<owner>/<name>.json, which the
 * Pages workflow writes (.github/scripts/build_catalog_data.py). Without it,
 * as in a local build, read the record from intReposInfo.json instead.
 * @param {string} repoName repository name (owner/repo format)
 * @returns {Promise<Object|null>} the record, or null if there is none
 */
function fetchRepoInfo(repoName) {
  const dataDir = `${window.config.baseUrl}/explore/github-data`;
  const repoPath = repoName.split('/').map(encodeURIComponent).join('/');
  return fetch(`${dataDir}/repos/${repoPath}.json`)
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(res.statusText))))
    .catch(() =>
      fetch(`${dataDir}/intReposInfo.json`)
        .then((res) => res.json())
        .then((infoJson) => (Object.hasOwn(infoJson.data, repoName) ? infoJson.data[repoName] : null)),
    );
}

/**
 * Fetch a repository's metrics.json (metrics plus its catalog metadata).
 * @param {string} repoName repository name (owner/repo format)
 * @returns {Promise<Object|null>} parsed metrics.json, or null if unavailable
 *   (renderEcosystemMetrics then shows the structure with all placeholders)
 */
function fetchMetrics(repoName) {
  // Extract repository name from owner/repo format (e.g., HDFGroup/hdf5 -> hdf5)
  const repoNameOnly = repoName.split('/')[1];
  const metricsPath = `${window.config.baseUrl}/explore/github-data/${repoNameOnly}-metrics/metrics.json`;

  return fetch(metricsPath)
    .then((res) => {
      if (!res.ok) {
        throw new Error(`Metrics file not found: ${repoNameOnly}-metrics/metrics.json`);
      }
      return res.json();
    })
    .catch((error) => {
      console.log('Ecosystem metrics not available:', error);
      return null;
    });
}

/**
 * Render ecosystem metrics as a pinwheel card grid.
 * Each sub-metric is a blade: color=meets threshold, muted=below threshold, gray=not collected.
 * Works for any repository — data comes from {repo}-metrics/metrics.json.
 * @param {Object|null} metrics parsed metrics.json (null = no data available)
 * @param {string} repoName repository name (owner/repo format)
 * @param {boolean} hasClangTidyMetrics whether this repo publishes clang-tidy data via CDash
 */
function renderEcosystemMetrics(metrics, repoName, hasClangTidyMetrics) {
  const metricsSection = document.getElementById('metrics-section');
  // The impact/ecosystem/quality sections, under `formatted` in files
  // written since corsa-center/metrics#110 and at the top level before.
  const sections = metrics ? (metrics.formatted || metrics) : null;
  // One metric's entry: formatted[dimension][metric], named by the metric's
  // path (ecosystem/licensing is formatted.ecosystem.licensing) since
  // corsa-center/metrics#117; keyed by CASS section number before.
  const sectionEntry = (dimData, item) =>
    (dimData && (dimData[item.key] || dimData[item.num])) || null;

  // ── Sub-metric definitions (CASS Sustainability Metrics Report v3) ──────────
  // Dimension colors: 3 hues from the dataviz categorical palette (crimson,
  // emerald, blue -- ~145-165deg apart), not the site's own palette, whose
  // green/teal were too close in both hue and lightness to tell apart.
  // Verified CVD-safe via validate_palette.js (worst adjacent ΔE 9.7).
  const DIMENSIONS = [
    {
      id: 'impact', label: 'Impact', icon: 'fa-line-chart',
      headerClass: 'impact-header', color: '#810E0E', muted: '#F5A3A3',
      headerGradient: 'linear-gradient(135deg, #810E0E 0%, #933131 33%, #A65555 66%, #B87878 100%)',
      items: [
        { key: 'citation_and_adoption', num: '4.1.1', blades: 5, short: 'Citation & Adoption', title: 'Software Citation and Adoption',
          subMetrics: ['Enhanced Citations and Mentions','Improved DOI Tracking','Comprehensive Citation Metadata','Advanced Dependency Analysis','AI-Enhanced Training Detection'] },
        { key: 'field_research', num: '4.1.2', blades: 3, short: 'Field Research', title: 'Field Research Impact',
          subMetrics: ['AI-Enhanced Publication Analysis','Comprehensive Institutional Tracking','Impact Narrative Extraction'] }
      ]
    },
    {
      id: 'ecosystem', label: 'Ecosystem', icon: 'fa-leaf',
      headerClass: 'ecosystem-header', color: '#0C6F4B', muted: '#A3F5D7',
      headerGradient: 'linear-gradient(135deg, #0C6F4B 0%, #308465 33%, #539980 66%, #77AE9A 100%)',
      items: [
        { key: 'governance', num: '4.2.1',  blades: 5,  short: 'CoC & Governance',    title: 'Codes of Conduct (CoC), Governance, and Contributor Guidelines',
          subMetrics: ['Enhanced Document Detection','Governance Keyword Analysis','OpenSSF Badge Integration','CHAOSS Governance Metrics','Governance Effectiveness Assessment'] },
        { key: 'licensing', num: '4.2.2',  blades: 5,  short: 'Licensing & FAIR',    title: 'Open-Source Licensing and FAIR Compliance',
          subMetrics: ['Enhanced License Detection','Automated FAIR4RS Assessment','OSI License Validation','License Exception Handling','FAIR Metadata Assessment'] },
        { key: 'active_maintenance', num: '4.2.3',  blades: 6,  short: 'Active Maintenance',  title: 'Active Maintenance',
          subMetrics: ['Commit Activity Pattern Analysis','Maintenance Mode Indicator Detection','Activity Trend Monitoring','Release Pattern Assessment','Multi-Channel Communication Activity','Contributor Abandonment Forecasting'] },
        { key: 'engagement', num: '4.2.4',  blades: 7,  short: 'Engagement',          title: 'Engagement',
          subMetrics: ['Response Time Tracking','Issue Resolution Analysis','Pull Request Flow Assessment','Support Request Closure Analysis','Engagement Quality Metrics','Communication Pattern Analysis','Community Participation Assessment'] },
        { key: 'outreach', num: '4.2.5',  blades: 8,  short: 'Outreach',            title: 'Outreach',
          subMetrics: ['New Contributor Tracking','Contributor Retention Analysis','Contributor Lifecycle Mapping','Contribution Type Diversity','Good First Issue Effectiveness','External Event Participation','Training Material Integration','Onboarding Infrastructure Assessment'] },
        { key: 'welcomeness', num: '4.2.6',  blades: 7,  short: 'Welcomeness',         title: 'Welcomeness',
          subMetrics: ['CHAOSS Community Experience Metrics','Response Quality and Tone Analysis','Communication Sentiment Analysis','Contributor Journey Mapping','Language and Communication Review','Leadership Role Representation','Decision-Making Visibility'] },
        { key: 'collaboration', num: '4.2.7',  blades: 5,  short: 'Collaboration',       title: 'Collaboration',
          subMetrics: ['Advanced Dependency Analysis','Cross-project Reference Detection','Interoperability Assessment','Collaboration Network Analysis','Standards Compliance Tracking'] },
        { key: 'financial_sustainability', num: '4.2.8',  blades: 5,  short: 'Financial',           title: 'Financial Sustainability',
          subMetrics: ['Enhanced Funding Documentation Analysis','Institutional Affiliation Tracking','NIH R50 Award Tracking','Corporate Sponsorship Detection','Funding Portfolio Analysis'] },
        { key: 'institutional_support', num: '4.2.9',  blades: 5,  short: 'Institutional',       title: 'Institutional & Organizational Support',
          subMetrics: ['RSE Position Detection','Institutional Support Tracking','Career Development Indicators','NIH R50 Award Integration','Institutional Policy Analysis'] },
        { key: 'project_longevity', num: '4.2.10', blades: 5,  short: 'Community Health',    title: 'Project Longevity and Community Health',
          subMetrics: ['Comprehensive Activity Analysis','Contributor Viability Assessment','Maintenance Mode Detection','Community Health Trends','Project Lifecycle Assessment'] }
      ]
    },
    {
      id: 'quality', label: 'Quality', icon: 'fa-star',
      headerClass: 'quality-header', color: '#084691', muted: '#9EC7FA',
      headerGradient: 'linear-gradient(135deg, #084691 0%, #2C61A1 33%, #507CB1 66%, #7597C1 100%)',
      items: [
        { key: 'reliability', num: '4.3.1', blades: 5,  short: 'Reliability',      title: 'Reliability and Robustness',
          subMetrics: ['Advanced Static Analysis','Enhanced Security Analysis','CERT Guidelines Compliance','Test Coverage Excellence','Reliability Trend Analysis'] },
        { key: 'development_practices', num: '4.3.2', blades: 5,  short: 'Dev Practices',    title: 'Development Practices',
          subMetrics: ['CI/CD Effectiveness Assessment','Testing Framework Excellence','Code Review Quality Analysis','Development Tool Integration','Community Contribution Facilitation'] },
        { key: 'reproducibility', num: '4.3.3', blades: 5,  short: 'Reproducibility',  title: 'Reproducibility',
          subMetrics: ['FAIR4RS Compliance Assessment','Containerization Excellence','Version Control Best Practices','Environment Management','Reproducibility Documentation'] },
        { key: 'usability', num: '4.3.4', blades: 5,  short: 'Usability',        title: 'Usability',
          subMetrics: ['User Experience Assessment','Documentation Completeness Analysis','Accessibility Feature Detection','Installation Success Tracking','Usage Analytics Integration'] },
        { key: 'accessibility', num: '4.3.5', blades: 5,  short: 'Accessibility',    title: 'Accessibility',
          subMetrics: ['Portable Build System Detection','Container Availability Assessment','Architecture Compatibility Analysis','Platform Documentation Evaluation','Deployment Environment Testing'] },
        { key: 'maintainability', num: '4.3.6', blades: 5,  short: 'Maintainability',  title: 'Maintainability and Understandability',
          subMetrics: ['Advanced Complexity Analysis','Code Quality Assessment','Documentation Quality Evaluation','Knowledge Distribution Analysis','Refactoring and Evolution Tracking'] },
        { key: 'performance', num: '4.3.7', blades: 10, short: 'Performance',      title: 'Performance and Efficiency',
          subMetrics: ['Performance Benchmarking Integration','Environmental Impact Assessment','Resource Utilization Analysis','Scalability Assessment','Optimization Practice Evaluation','Memory Efficiency Analysis','I/O Performance Profiling','Algorithmic Complexity Assessment','Power Measurement Integration','Performance Portability Assessment'] },
        { key: 'supply_chain', num: '4.3.8', blades: 4,  short: 'Supply Chain',     title: 'Software Supply Chain Integrity',
          subMetrics: ['SBOM Detection','Build Provenance','Dependency Vulnerability Posture','Dependency Freshness'] }
      ]
    }
  ];

  // Publish each dimension's solid color and header gradient as CSS custom
  // properties so metrics.scss follows them automatically -- change a color
  // above and nothing in the CSS needs to be touched.
  DIMENSIONS.forEach(dim => {
    document.documentElement.style.setProperty(`--dim-${dim.id}`, dim.color);
    document.documentElement.style.setProperty(`--dim-${dim.id}-header`, dim.headerGradient);
  });

  // ── Helpers ─────────────────────────────────────────────────────────────────
  const SCORE_KEYS = new Set(['score', 'compliance score']);

  function countSubItems(html) {
    const div = document.createElement('div');
    div.innerHTML = html;
    let n = 0;
    div.querySelectorAll('p').forEach(p => {
      const s = p.querySelector('strong');
      if (!s) return;
      if (!SCORE_KEYS.has(s.textContent.replace(':', '').trim().toLowerCase())) n++;
    });
    return n || 4;
  }

  function parseScore(html) {
    if (!html) return null;
    const div = document.createElement('div');
    div.innerHTML = html;
    const text = div.textContent || '';
    const m = text.match(/Score:\s*([\d.]+)\/(\d+)/);
    if (!m) return null;
    const raw = +m[1], denom = +m[2];
    let failing = 0, na = 0, rows = 0;
    div.querySelectorAll('p').forEach(p => {
      if (p.classList.contains('sub-detail')) return;
      if (!p.querySelector('strong')) return;
      if (SCORE_KEYS.has(p.querySelector('strong').textContent.replace(':', '').trim().toLowerCase())) return;
      rows++;
      if (p.textContent.includes('✗')) failing++;
      else if (/\bN\/A\b|not applicable/i.test(p.textContent)) na++;
    });
    // The collector's own denominator only counts sub-metrics it actually
    // scored -- one not implemented yet, or unavailable this run
    // has a row here but isn't part of that count. Widen the wheel to the
    // number of sub-metric rows actually present so those still claim a
    // (gray, not-collected) slot instead of shrinking the whole wheel.
    if (denom <= 20) return { filled: raw, failing, na, total: Math.max(denom, rows), label: `${raw}/${denom}` };
    // A percentage score (e.g. "30.0/100") is a single computed value, not
    // a per-row pass/fail verdict -- every row here is a plain data point
    // that was successfully collected, not a "failing" check. Show them all
    // as collected; the score itself is reported as text, not wedge fill.
    const total = countSubItems(html);
    return { filled: total - na, failing: 0, na, total, label: `${raw}/${denom}` };
  }

  // Single pinwheel-blade outline, drawn pointing "up" from a local origin
  // at (0,0); pinwheelSVG rotates copies of it around a hub.
  function bladePath(S) {
    const R = S * 0.41, ri = S * 0.13, sw = S * 0.13, rw = S * 0.065, leanX = S * 0.09;
    return `M ${-rw} ${-ri} C ${-sw*1.1} ${-(ri+R)*0.42}, ${-sw*0.3+leanX} ${-R*0.82}, ${leanX} ${-R} C ${sw*0.7+leanX} ${-R*0.82}, ${sw*1.0} ${-(ri+R)*0.42}, ${rw} ${-ri} Z`;
  }

  function pinwheelSVG(filled, failing, na, total, color, muted) {
    const S = 64, cx = S / 2, cy = S / 2;
    const ri = S * 0.13;
    const bPath = bladePath(S);
    const GRAY = '#d1d5db';
    const NA_STROKE = '#94a3b8';
    let paths = '';
    for (let i = 0; i < total; i++) {
      const deg = (360 / total) * i;
      const t = `translate(${cx},${cy}) rotate(${deg.toFixed(1)})`;
      if (i < filled) {
        paths += `<path d="${bPath}" fill="${color}" transform="${t}"/>`;
      } else if (i < filled + failing) {
        paths += `<path d="${bPath}" fill="${muted}" transform="${t}"/>`;
      } else if (i < filled + failing + na) {
        paths += `<path d="${bPath}" fill="none" stroke="${NA_STROKE}" stroke-width="1.5" stroke-dasharray="3 2" transform="${t}"/>`;
      } else {
        paths += `<path d="${bPath}" fill="${GRAY}" transform="${t}"/>`;
      }
    }
    paths += `<circle cx="${cx}" cy="${cy}" r="${ri*0.75}" fill="#fff" stroke="#e2e8f0" stroke-width="1"/>`;
    return `<svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}" xmlns="http://www.w3.org/2000/svg">${paths}</svg>`;
  }

  // Legend icon: one box per dimension, in that dimension's color, connected
  // side by side -- shows the actual chart hues instead of a single generic
  // swatch color.
  function legendBoxCluster(colors) {
    const S = 16, gap = 2;
    const w = colors.length * S + (colors.length - 1) * gap;
    const h = S;
    const boxes = colors.map((c, i) =>
      `<rect x="${i * (S + gap)}" y="0" width="${S}" height="${S}" rx="2" fill="${c}"/>`
    ).join('');
    return `<svg class="pw-legend-boxes" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${boxes}</svg>`;
  }

  // ── Build HTML ───────────────────────────────────────────────────────────────
  // The collection pipeline runs on its own schedule, separate from the
  // dashboard's daily data refresh, so this can lag well behind "today" --
  // show it rather than let stale data pass as current.
  let lastUpdatedHTML = '';
  if (metrics && metrics.generated_at) {
    const generatedDate = new Date(metrics.generated_at);
    if (!isNaN(generatedDate)) {
      const dateLabel = generatedDate.toLocaleDateString('en-US', {
        year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'
      });
      lastUpdatedHTML = `<div class="metrics-last-updated">Data last updated ${dateLabel}</div>`;
    }
  }

  // The collector writes report.html beside metrics.json: the same results
  // as one page, with an anchor per metric named by its path
  // (ecosystem/active_maintenance -> #ecosystem-active_maintenance). Links
  // to it stay hidden until a HEAD request confirms this package has one.
  const reportUrl = metrics
    ? `${window.config.baseUrl}/explore/github-data/${repoName.split('/')[1]}-metrics/report.html`
    : null;
  const reportAnchor = (dim, item) => `${reportUrl}#${dim.id}-${item.key}`;
  const fullReportHTML = reportUrl
    ? `<div class="pw-report-row"><a class="pw-report-link" href="${reportUrl}" target="_blank" rel="noopener"><span class="fa fa-file-text-o"></span> Full report</a></div>`
    : '';

  const passingBlades = legendBoxCluster(DIMENSIONS.map(d => d.color));
  const failingBlades = legendBoxCluster(DIMENSIONS.map(d => d.muted));
  const legendHTML = `
    <div class="pw-legend" role="note" aria-label="Metric blade legend. Blade color matches each dimension's section color.">
      <span class="pw-legend-item">${passingBlades}Collected, meets threshold</span>
      <span class="pw-legend-item">${failingBlades}Collected, below threshold</span>
      <span class="pw-legend-item"><span class="pw-legend-swatch pw-legend-swatch--na"></span>Not applicable</span>
      <span class="pw-legend-item"><span class="pw-legend-swatch pw-legend-swatch--pending"></span>Not yet implemented or unavailable this run</span>
      ${hasClangTidyMetrics ? '<span class="pw-legend-item"><span class="pw-legend-badge">&#9670;</span>Explorable via external tool</span>' : ''}
    </div>`;

  let html = `<div class="pw-metrics-container">
    <div class="metrics-header">
      <h2 class="metrics-main-title">Metrics</h2>
      ${lastUpdatedHTML}
      ${fullReportHTML}
      ${legendHTML}
    </div>`;

  DIMENSIONS.forEach(dim => {
    const dimData = sections ? sections[dim.id] : null;
    html += `
      <div class="metric-dimension pw-dimension" id="pw-dim-${dim.id}">
        <div class="dimension-header ${dim.headerClass} pw-dim-header" style="cursor:pointer">
          <span class="pw-dim-icon"><span class="fa ${dim.icon}"></span></span>
          <h3 style="margin:0">${dim.label}</h3>
          ${reportUrl
            ? `<a class="pw-report-link pw-dim-report-link" href="${reportAnchor(dim, dim.items[0])}" target="_blank" rel="noopener" title="${dim.label} in the full report" aria-label="${dim.label} in the full report"><span class="fa fa-external-link"></span></a>`
            : ''}
          <span class="pw-accordion-arrow fa fa-chevron-down" style="margin-left:auto;font-size:11px;color:rgba(255,255,255,0.75)"></span>
        </div>
        <div class="pw-card-grid">`;

    dim.items.forEach(item => {
      const entry = sectionEntry(dimData, item);
      const data = entry ? entry.data : null;
      const score = parseScore(data);
      const blades = item.blades || 4;
      const filled = data ? (score ? score.filled : blades) : 0;
      const failing = data ? (score ? score.failing : 0) : 0;
      const na = data ? (score ? score.na : 0) : 0;
      const total = score ? score.total : blades;
      const collected = filled + failing;
      const isPending = !data;
      const pwColor = isPending ? '#cbd5e1' : dim.color;
      const pwMuted = isPending ? '#e2e8f0' : dim.muted;
      const scoreHTML = data
        ? `<span>${filled}/${collected} ●</span>` + (collected < total ? `<span class="pw-score-total"> /${total}</span>` : '')
        : `<span class="pw-score-total">○ pending</span>`;

      html += `<div class="metric-card pw-card ${data ? 'has-data' : ''}"
                    style="color:${isPending ? '#94a3b8' : dim.color}"
                    data-dim="${dim.id}" data-key="${item.key}" title="${item.title}">
        ${pinwheelSVG(filled, failing, na, total, pwColor, pwMuted)}
        <div class="card-title">${item.short}</div>
      </div>`;
    });

    html += `</div>
        <div class="pw-detail-panel" id="pw-detail-${dim.id}">
          <div class="pw-detail-header">
            <span class="pw-detail-dot" style="background:${dim.color}"></span>
            <span class="pw-detail-title"></span>
            ${reportUrl
              ? `<a class="pw-report-link pw-detail-report-link" target="_blank" rel="noopener">View in full report <span class="fa fa-external-link"></span></a>`
              : ''}
          </div>
          <div class="pw-detail-body"></div>
        </div>
      </div>`;
  });

  html += '</div>';
  metricsSection.innerHTML = html;

  if (reportUrl) {
    fetch(reportUrl, { method: 'HEAD' })
      .then((res) => {
        if (res.ok) metricsSection.querySelector('.pw-metrics-container').classList.add('pw-has-report');
      })
      .catch(() => {});
  }

  // ── Wire up interactions via event delegation ────────────────────────────────
  DIMENSIONS.forEach(dim => {
    const dimData = sections ? sections[dim.id] : null;
    const dimEl = document.getElementById(`pw-dim-${dim.id}`);
    const panel = document.getElementById(`pw-detail-${dim.id}`);
    const grid  = dimEl.querySelector('.pw-card-grid');
    let activeCard = null;

    // Accordion header
    dimEl.querySelector('.pw-dim-header').addEventListener('click', (e) => {
      if (e.target.closest('.pw-dim-report-link')) return; // follow the link, don't toggle
      const collapsed = grid.style.display === 'none';
      grid.style.display = collapsed ? '' : 'none';
      panel.style.display = collapsed ? '' : 'none';
      const arrow = dimEl.querySelector('.pw-accordion-arrow');
      arrow.style.transform = collapsed ? '' : 'rotate(-90deg)';
    });

    // Card clicks
    grid.addEventListener('click', e => {
      const card = e.target.closest('.pw-card');
      if (!card) return;

      const itemDef = dim.items.find(i => i.key === card.dataset.key);
      const entry   = sectionEntry(dimData, itemDef);
      const data    = entry ? entry.data : null;

      const opening = card !== activeCard;
      if (activeCard) { activeCard.classList.remove('active'); activeCard = null; }
      panel.classList.remove('pw-detail-visible');

      if (opening) {
        card.classList.add('active');
        activeCard = card;
        const titleEl = panel.querySelector('.pw-detail-title');
        const detailReportLink = panel.querySelector('.pw-detail-report-link');
        if (detailReportLink) detailReportLink.href = reportAnchor(dim, itemDef);
        const sectionDesc = SECTION_DESCRIPTIONS[`${dim.id}/${itemDef.key}`];
        const titleText = itemDef ? itemDef.title : '';
        if (sectionDesc) {
          const sup = `<sup class="metric-help" tabindex="0" role="button" `
            + `aria-label="About ${escapeAttr(titleText)}" `
            + `data-desc="${escapeAttr(sectionDesc)}">?</sup>`;
          titleEl.innerHTML = titleText + sup;
          attachTooltipHandlers(titleEl);
        } else {
          titleEl.textContent = titleText;
        }

        let bodyHTML = data || '';
        if (!data && itemDef && itemDef.subMetrics) {
          // "Advanced Complexity Analysis" (4.3.6) is exactly what the Project
          // Metric Visualizer already computes from clang-tidy/CDash output --
          // mark it as explorable via that tool instead of a plain dead end,
          // since the pinwheel's compact blades have no per-sub-metric identity
          // to color individually (they're a filled/failing/na count, not a map).
          bodyHTML = itemDef.subMetrics.map(sm => {
            const desc = SUBMETRIC_DESCRIPTIONS[sm];
            const sup = desc
              ? `<sup class="metric-help" tabindex="0" role="button" aria-label="About ${escapeAttr(sm)}" data-desc="${escapeAttr(desc)}">?</sup>`
              : '';
            if (sm === 'Advanced Complexity Analysis' && hasClangTidyMetrics) {
              const complexityLink = `<a class="pw-complexity-link" href="${window.config.baseUrl}/explore/project-metrics/metrics/?repo=${encodeURIComponent(repoName)}" target="_blank" rel="noopener"><span class="fa fa-bar-chart"></span> View live complexity metrics</a>`;
              return `<p class="pw-pending-sub pw-pending-sub--explorable"><span class="pw-legend-badge">&#9670;</span>${sm}${sup} ${complexityLink}</p>`;
            }
            return `<p class="pw-pending-sub">${sm}${sup}</p>`;
          }).join('') + '<p class="pw-pending-note">Data collection not yet implemented for this metric.</p>';
        } else if (!data) {
          bodyHTML = '<p class="pw-pending-note">Data collection pending.</p>';
        }
        // Strip the Score: line from the detail body
        bodyHTML = bodyHTML.replace(/<p[^>]*><strong>Score:<\/strong>[^<]*<\/p>/g, '');
        // Colorize ✓ and ✗ symbols
        bodyHTML = bodyHTML.replace(/✓/g, '<span style="color:#16a34a;font-weight:600">✓</span>');
        bodyHTML = bodyHTML.replace(/✗/g, '<span style="color:#dc2626;font-weight:600">✗</span>');
        // Inject sub-metric help tooltips for collected sections
        if (data) bodyHTML = addSubmetricTooltips(bodyHTML);

        const body = panel.querySelector('.pw-detail-body');
        body.innerHTML = bodyHTML;
        attachTooltipHandlers(body);
        body.querySelectorAll('p').forEach(p => {
          if (p.classList.contains('sub-detail')) return;
          const t = p.textContent;
          // "Not yet collected" is the wording in metrics written before
          // corsa-center/metrics split it into these two.
          if (/Not yet implemented|Unavailable|Not yet collected/.test(t)) { p.classList.add('pw-not-collected'); return; }
          const strong = p.querySelector('strong');
          if (!strong) return;
          if (t.includes('✓')) { strong.style.color = '#16a34a'; return; }
          if (t.includes('✗')) { strong.style.color = '#dc2626'; return; }
          // No ✓/✗ check mark -- a raw count or score (e.g. Citation &
          // Adoption's GitHub Stars, Citation Score). There's no failing
          // reading for a bare number, so just distinguish "there's evidence"
          // (green) from "zero/no evidence" (gray) rather than guess a
          // pass/fail threshold. Split on the first ':' rather than reading
          // past <strong> directly, since a tooltipped label's injected
          // <sup> leaves <strong> unclosed and it ends up wrapping the value.
          const valueText = t.slice(t.indexOf(':') + 1);
          const num = valueText.match(/[\d,]+(?:\.\d+)?/);
          const value = num ? parseFloat(num[0].replace(/,/g, '')) : 0;
          strong.style.color = value > 0 ? '#16a34a' : '#94a3b8';
        });
        panel.classList.add('pw-detail-visible');
      }
    });
  });
}

// ─── CASS v3 per-package metrics rendering ────────────────────────────────────

/**
 * Brief descriptions for each CASS v3 section, sourced from the
 * CASS Sustainability Metrics Report v3, keyed by metric path.
 */
const SECTION_DESCRIPTIONS = {
  'impact/citation_and_adoption': 'Measures how frequently and accurately the software is cited in academic literature and adopted across research ecosystems, including DOI tracking and dependency analysis.',
  'impact/field_research': "Assesses the software's contribution to scientific discoveries and research outcomes within specific research domains.",
  'ecosystem/governance': 'Evaluates the presence and quality of governance documents, codes of conduct, and contributor guidelines that define community behavior and decision-making processes.',
  'ecosystem/licensing': "Assesses the clarity and permissiveness of the project's license and its alignment with FAIR (Findable, Accessible, Interoperable, Reusable) principles for research software.",
  'ecosystem/active_maintenance': 'Measures the level of ongoing development activity including commit frequency, release cadence, and responsiveness to maintenance signals.',
  'ecosystem/engagement': 'Evaluates how responsive and active the project team is in addressing issues, pull requests, and community support requests.',
  'ecosystem/outreach': 'Measures efforts to attract new contributors, retain existing ones, and grow the project community through events and training materials.',
  'ecosystem/welcomeness': 'Assesses the quality and inclusiveness of community interactions, including communication tone, contributor journey support, and leadership diversity.',
  'ecosystem/collaboration': 'Evaluates cross-project dependencies, interoperability with other tools, and participation in the broader scientific software ecosystem.',
  'ecosystem/financial_sustainability': 'Measures the diversity and stability of funding sources, including grants, corporate sponsors, and institutional support.',
  'ecosystem/institutional_support': 'Assesses organizational backing through dedicated RSE positions, institutional commitments, and career development pathways for research software engineers.',
  'ecosystem/project_longevity': 'Evaluates long-term sustainability indicators including contributor diversity, activity trends, and community resilience over time.',
  'quality/reliability': 'Measures code correctness and safety through static analysis, security scanning, test coverage, and adherence to coding standards.',
  'quality/development_practices': 'Evaluates the maturity of CI/CD pipelines, testing frameworks, code review processes, and development tooling.',
  'quality/reproducibility': 'Assesses whether the software can be reliably built and executed across different environments, including containerization and FAIR4RS compliance.',
  'quality/usability': 'Measures how accessible the software is to its intended users, including documentation quality, installation ease, and user experience.',
  'quality/accessibility': 'Evaluates the ability to build and run across diverse computing platforms, architectures, and deployment environments.',
  'quality/maintainability': 'Assesses code complexity, documentation quality, knowledge distribution among contributors, and long-term code evolution patterns.',
  'quality/performance': 'Measures computational performance, resource utilization, scalability, and environmental impact across different hardware platforms and architectures.',
  'quality/supply_chain': 'Assesses the transparency and verifiability of the build and distribution pipeline, including bill-of-materials publication, build provenance, and dependency currency.',
};

/**
 * Descriptions for each CASS v3 sub-metric, sourced from the
 * CASS Sustainability Metrics Report v3.
 */
const SUBMETRIC_DESCRIPTIONS = {
  // 4.1.1 Software Citation and Adoption
  "Enhanced Citations and Mentions": "Advanced tools, including Semantic Scholar's enhanced API (2024), OpenAlex's comprehensive scholarly database, and AI-powered citation extraction from preprints and grey literature.",
  "Improved DOI Tracking": "Integration with Software Heritage, Zenodo enhanced APIs, and emerging platforms like DataCite for comprehensive software publication tracking.",
  "Comprehensive Citation Metadata": "Enhanced CITATION.cff and codemeta.json detection with validation tools and automated metadata quality assessment for machine-readable software citation.",
  "Advanced Dependency Analysis": "Multi-platform ecosystem mapping including Spack, conda-forge, PyPI, CRAN, Bioconductor, and domain-specific package managers.",
  "AI-Enhanced Training Detection": "Machine learning-powered analysis of educational content across platforms including Coursera, edX, institutional repositories, and GitHub Classroom materials.",
  "Reverse-Dependency Analysis": "Count of downstream packages and repositories that declare this software as a dependency, via package-registry APIs (ecosyste.ms).",
  "Package-Manager Downloads": "Download counts from the package registries the software is distributed through. Evidence of distribution rather than use, and not comparable across registries with different reporting windows.",
  // 4.1.1 renders its own labels instead of the report's five sub-metric
  // names (see METRICS_CATALOG.md) -- these compose the Citation Score.
  "Formal Citations": "Peer-reviewed academic citation count from Semantic Scholar and OpenAlex. Weighted 40% of the Citation Score.",
  "Informal Mentions": "Mentions in blog posts, documentation, and other non-peer-reviewed sources, via Semantic Scholar. Weighted 20% of the Citation Score.",
  "Dependent Packages": "Count of downstream dependents. GitHub's API has no direct 'used by' count, so fork count is used as a proxy. Weighted 30% of the Citation Score.",
  "GitHub Stars": "Star count from the GitHub API. Shown as context alongside the Citation Score; not itself weighted into it.",
  "GitHub Forks": "Fork count from the GitHub API. Shown as context alongside the Citation Score; not itself weighted into it -- the same count also stands in for Dependent Packages, which is weighted.",
  "Citation Score": "Weighted composite (0-100) of Formal Citations (40%), Dependent Packages (30%), Informal Mentions (20%), and DOI Resolutions (10%).",
  // 4.1.2 Field Research Impact
  "AI-Enhanced Publication Analysis": "Large language model-powered analysis of scientific literature to identify software-enabled discoveries and methodological innovations.",
  "Comprehensive Institutional Tracking": "Advanced web scraping and API integration with major research facilities, national laboratories, and computational centers.",
  "Impact Narrative Extraction": "Natural language processing to identify and categorize impact claims from publications, facility reports, and research announcements.",
  // 4.2.1 Codes of Conduct, Governance, and Contributor Guidelines
  "Enhanced Document Detection": "Advanced file scanning for CODE_OF_CONDUCT.md, CONTRIBUTING.md, GOVERNANCE.md, and variant naming conventions using GitHub Contents API.",
  "Governance Keyword Analysis": "Natural language processing to detect governance-related keywords, decision-making processes, and community structure indicators.",
  "OpenSSF Badge Integration": "Automated assessment of OpenSSF Best Practices Badge completion status, particularly governance documentation requirements.",
  "OpenSSF Scorecard": "Automated OpenSSF Scorecard assessment (0–10) covering branch protection, code review, dependency update automation, and vulnerability disclosure, with a per-check breakdown of the checks below threshold.",
  "CHAOSS Governance Metrics": "Implementation of standardized CHAOSS governance health indicators, including decision-making transparency and community participation metrics.",
  "Governance Effectiveness Assessment": "Analysis of issue resolution patterns, decision implementation tracking, and community participation in governance processes.",
  // 4.2.2 Open-Source Licensing and FAIR Compliance
  "Enhanced License Detection": "Advanced SPDX license identification with improved parsing of license exceptions (e.g., 'Apache 2.0 with LLVM exceptions').",
  "Automated FAIR4RS Assessment": "Integration with FAIR-IMPACT project tools, including FAIRsoft and F-UJI Extended Service for quantitative FAIR compliance checking.",
  "OSI License Validation": "Comprehensive comparison against the Open Source Initiative-approved license list with automated compliance scoring.",
  "License Exception Handling": "Specialized tools for detecting and correctly categorizing license modifications and exceptions that standard APIs miss.",
  "FAIR Metadata Assessment": "Automated evaluation of research software metadata quality, documentation completeness, and interoperability standards.",
  // 4.2.3 Active Maintenance
  "Commit Activity Pattern Analysis": "Evaluation of commit frequency, seasonal trends, and gaps using 20-day rolling windows to forecast contributor activity.",
  "Maintenance Mode Indicator Detection": "Automated identification of archive status flags, maintenance mode labels, and explicit abandonment announcements in README files or repository descriptions.",
  "Activity Trend Monitoring": "Tracking of overall project activity patterns to distinguish stable mature projects from concerning declines that may indicate abandonment risk.",
  "Release Pattern Assessment": "Examination of release frequency, versioning schemes, semantic versioning compliance, and the ratio of feature development to bug fixes over time.",
  "Multi-Channel Communication Activity": "Observation of mailing lists, forums, Slack/Discord channels, and other community platforms for signs of active engagement.",
  "Contributor Abandonment Forecasting": "Probabilistic modeling based on recent contribution patterns to identify contributors at risk of abandonment using survival analysis techniques.",
  // 4.2.4 Engagement
  "Response Time Tracking": "Measurement of time to first response for issues, pull requests, and discussions, filtering automated bot responses and tracking by contributor type.",
  "Issue Resolution Analysis": "Tracking of issue resolution time, the ratio of open to closed issues, and identification of persistent backlogs indicating maintainer overload.",
  "Pull Request Flow Assessment": "Analysis of pull request opening and closing patterns, time to merge, and the ratio of PRs accepted versus closed without merge.",
  "Support Request Closure Analysis": "Tracking the ratio of closed versus opened support requests over time to identify trends in community responsiveness and maintainer capacity.",
  "Engagement Quality Metrics": "Analysis of interaction patterns focusing on depth and quality of maintainer responses, including comprehensiveness, actionability, and follow-through.",
  "Communication Pattern Analysis": "Examination of response consistency across issue types, contributor types, and channels to identify potential gaps or biases in engagement.",
  "Community Participation Assessment": "Analysis of issue resolution by non-core members, indicating distributed decision-making and community empowerment beyond core maintainer teams.",
  // 4.2.5 Outreach
  "New Contributor Tracking": "Measurement of new contributors making their first contribution across code commits, issue creation, pull requests, and code reviews, tracking trends over time.",
  "Contributor Retention Analysis": "Comprehensive tracking of contributor progression from first-time to casual to repeat contributors, including cohort analysis.",
  "Contributor Lifecycle Mapping": "Longitudinal analysis tracking individual contributor trajectories from initial discovery through sustained participation.",
  "Contribution Type Diversity": "Assessment of contribution types beyond code, including documentation, community management, event participation, mentorship, and translation.",
  "Good First Issue Effectiveness": "Analysis of newcomer-labeled issues and their impact on new contributor attraction, monitoring frequency, resolution rates, and time-to-claim metrics.",
  "External Event Participation": "Tracking of project representation at conferences, workshops, and meetups, including correlation with new contributor activity spikes.",
  "Training Material Integration": "Detection of project inclusion in educational content across Coursera, edX, institutional repositories, and university curricula.",
  "Onboarding Infrastructure Assessment": "Evaluation of onboarding resources, getting-started guides, contribution pathways, and mentorship program structure.",
  // 4.2.6 Welcomeness
  "CHAOSS Community Experience Metrics": "Assessments based on the CHAOSS framework, including measures related to welcoming, learning, contributing, and proposing changes.",
  "Response Quality and Tone Analysis": "Evaluating communication quality in community support, considering tone, clarity, acknowledgment of contributions, and constructiveness.",
  "Communication Sentiment Analysis": "Automated tracking of sentiment in community channels to identify general tone, potential conflict, and changes in interaction quality.",
  "Contributor Journey Mapping": "Automated analysis of onboarding success rates, retention patterns, contributor role progression, and common disengagement points.",
  "Language and Communication Review": "Analyzing documentation and communications for clarity, adherence to communication standards, and use of welcoming language.",
  "Leadership Role Representation": "Analyzing the distribution of leadership roles among different contributor demographics, locations, and organizational affiliations.",
  "Decision-Making Visibility": "Evaluating the accessibility of decision-making processes, meeting summaries, roadmap transparency, and community input in major decisions.",
  // 4.2.7 Collaboration
  "Cross-project Reference Detection": "AI-powered analysis of GitHub Issues and PRs for collaboration mentions, cross-project references, and shared development activities.",
  "Interoperability Assessment": "Automated analysis of API standards compliance, data format standardization, and integration capabilities.",
  "Collaboration Network Analysis": "Network analysis of contributor overlaps, shared dependencies, and cross-project communication patterns.",
  "Standards Compliance Tracking": "Assessment of adherence to domain-specific standards and protocols for scientific software interoperability.",
  // 4.2.8 Financial Sustainability
  "Enhanced Funding Documentation Analysis": "AI-powered parsing of README.md, FUNDING.yml, and documentation for comprehensive sponsorship and funding acknowledgment detection.",
  "Institutional Affiliation Tracking": "Advanced analysis of contributor organizational diversity using GitHub Users API and institutional email domain analysis.",
  "NIH R50 Award Tracking": "Specific monitoring for NIH Research Software Engineer award recipients and similar dedicated funding mechanisms.",
  "Corporate Sponsorship Detection": "Automated detection of corporate funding, in-kind contributions, and industry partnership indicators.",
  "Funding Portfolio Analysis": "Comprehensive assessment of funding source diversity, amounts, and temporal distribution patterns.",
  // 4.2.9 Institutional & Organizational Support
  "RSE Position Detection": "Automated identification of contributors with dedicated RSE titles or research software career positions using LinkedIn API and institutional directory analysis.",
  "Institutional Support Tracking": "Analysis of funding acknowledgments for institutional software development commitments and career pathway indicators.",
  "Career Development Indicators": "Detection of professional development activities, RSE community participation, and career advancement opportunities.",
  "NIH R50 Award Integration": "Specific tracking of NIH Research Software Engineer award recipients and similar dedicated career funding mechanisms.",
  "Institutional Policy Analysis": "Assessment of institutional policies supporting research software development and RSE career recognition.",
  // 4.2.10 Project Longevity and Community Health
  "Comprehensive Activity Analysis": "Multi-dimensional tracking of commit history, release frequency, issue resolution patterns, and community engagement indicators.",
  "Contributor Viability Assessment": "Analysis of contributor diversity, retention patterns, knowledge distribution, and succession planning indicators.",
  "Maintenance Mode Detection": "Automated detection of sustainability warning indicators, including pinned maintenance notices, archive status, and reduced activity patterns.",
  "Community Health Trends": "Longitudinal analysis of community engagement patterns, contributor onboarding success, and long-term participation trends.",
  "Project Lifecycle Assessment": "Classification of project maturity stages with appropriate sustainability indicators for each lifecycle phase.",
  // 4.3.1 Reliability and Robustness
  "Advanced Static Analysis": "Modern tools like DeepSource, CodeAnt.ai, or SemGrep with AI-powered analysis achieving improved false positive rates compared to traditional tools.",
  "Enhanced Security Analysis": "Comprehensive vulnerability detection using SAST/DAST tools, dependency vulnerability scanning, and automated security patch recommendations.",
  "CERT Guidelines Compliance": "Automated assessment of CERT Secure Coding Guidelines adherence with a specific focus on memory safety, input validation, and error handling.",
  "Test Coverage Excellence": "Advanced coverage analysis including branch coverage, mutation testing, and coverage quality assessment beyond simple percentage metrics.",
  "Reliability Trend Analysis": "Longitudinal tracking of defect density, Mean Time Between Failures (MTBF), and reliability improvement patterns.",
  // 4.3.2 Development Practices
  "CI/CD Effectiveness Assessment": "Analysis of pipeline success rates, build performance, deployment frequency, and automation quality using GitHub Actions, GitLab CI, or other platform APIs.",
  "Testing Framework Excellence": "Comprehensive evaluation of testing practices, including unit, integration, performance, and security testing coverage.",
  "Code Review Quality Analysis": "Assessment of review participation, review thoroughness, defect detection rates, and knowledge sharing through review processes.",
  "Development Tool Integration": "Analysis of linter configuration, code formatting consistency, dependency management, and development environment standardization.",
  "Community Contribution Facilitation": "Evaluation of how development practices support external contributions and community engagement.",
  // 4.3.3 Reproducibility
  "FAIR4RS Compliance Assessment": "Automated evaluation using FAIR-IMPACT project tools, including FAIRsoft and F-UJI Extended Service for quantitative FAIR compliance scoring.",
  "Containerization Excellence": "Analysis of Docker, Singularity, or other container configurations with emphasis on build success, documentation quality, and reproducibility testing.",
  "Version Control Best Practices": "Assessment of semantic versioning, release management, dependency pinning, and reproducible build configurations.",
  "Environment Management": "Evaluation of dependency management practices, environment specification completeness, and cross-platform compatibility.",
  "Reproducibility Documentation": "Analysis of installation instructions, usage examples, and reproducibility claims with validation testing where possible.",
  // 4.3.4 Usability
  "User Experience Assessment": "Integration with validated instruments like the User Experience Questionnaire (UEQ) with psychometric validation across 30+ languages.",
  "Documentation Completeness Analysis": "Automated evaluation of installation instructions, API documentation, tutorial availability, and user guide quality.",
  "Accessibility Feature Detection": "Analysis of internationalization support, UI accessibility features, alternative text for images, and inclusive design practices.",
  "Installation Success Tracking": "Automated testing of installation procedures across different platforms, package managers, and computing environments.",
  "Usage Analytics Integration": "Assessment of user engagement patterns, common user pathways, and usability pain points through analytics where available.",
  // 4.3.5 Accessibility (Portability)
  "Portable Build System Detection": "Analysis of installation scripts and portable build systems (e.g., Spack, Conda, CMake) with cross-platform compatibility assessment.",
  "Container Availability Assessment": "Evaluation of Docker, Singularity container availability and functionality across different container platforms.",
  "Architecture Compatibility Analysis": "Assessment of compatibility with accelerators, modern architectures, and diverse hardware configurations.",
  "Platform Documentation Evaluation": "Analysis of setup documentation quality across different platforms, clusters, and computing environments.",
  "Deployment Environment Testing": "Automated testing of software deployment across representative computing environments.",
  // 4.3.6 Maintainability and Understandability
  "Advanced Complexity Analysis": "Modern tools assessing cyclomatic complexity, cognitive complexity, nesting depth, and maintainability indices with AI-powered insights.",
  "Code Quality Assessment": "Comprehensive analysis of code duplication, design patterns, architectural consistency, and technical debt indicators.",
  "Documentation Quality Evaluation": "Assessment of code comments, API documentation, architectural documentation, and developer onboarding materials.",
  "Knowledge Distribution Analysis": "Evaluation of code ownership patterns, contributor knowledge distribution, and bus factor assessment for maintainability risks.",
  "Refactoring and Evolution Tracking": "Analysis of code evolution patterns, refactoring frequency, and maintenance burden trends over time.",
  // 4.3.7 Performance and Efficiency
  "Performance Benchmarking Integration": "Automated assessment using established benchmark suites, including HPC Challenge, SPEC benchmarks, and domain-specific performance tests.",
  "Environmental Impact Assessment": "Integration with ISO/IEC 21031:2024 SCI specification for carbon footprint measurement and energy efficiency optimization.",
  "Resource Utilization Analysis": "Comprehensive monitoring of CPU efficiency, memory usage patterns, I/O performance, and GPU utilization optimization.",
  "Scalability Assessment": "Analysis of parallel computing support, distributed system capabilities, and performance scaling characteristics.",
  "Optimization Practice Evaluation": "Assessment of compiler optimization usage, profiling tool integration, and performance-focused development practices.",
  "Memory Efficiency Analysis": "Profiling tools (Valgrind, Heaptrack) to measure memory footprint, leak detection, and allocation patterns.",
  "I/O Performance Profiling": "Darshan and parallel I/O benchmarks for characterizing file system access patterns and throughput.",
  "Algorithmic Complexity Assessment": "Static analysis tools to identify computational complexity, with validation through scaling studies.",
  "Power Measurement Integration": "RAPL (Running Average Power Limit) interface, NVML for GPU power, and external power meters for energy consumption validation.",
  "Performance Portability Assessment": "Consistent benchmarking across CPU architectures (x86, ARM, POWER), GPU vendors (NVIDIA, AMD, Intel), and accelerators.",
  // 4.3.8 Software Supply Chain Integrity
  "SBOM Detection": "Detection of a Software Bill of Materials in SPDX or CycloneDX format, either committed to the repository root or published as a release asset.",
  "Build Provenance": "Detection of a SLSA or in-toto build attestation published alongside a release, evidencing how and where the artifact was built.",
  "Dependency Vulnerability Posture": "Count of dependencies carrying known unpatched vulnerabilities and the interval between advisory publication and a shipped fix.",
  "Dependency Freshness": "Aggregate age of declared dependencies relative to their current upstream releases, expressed in libyears or an equivalent measure.",
};

/**
 * Escape a string for use in an HTML attribute value.
 * @param {string} str
 * @returns {string}
 */
function escapeAttr(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Post-process a CASS section's HTML string to insert a clickable "?"
 * superscript after each sub-metric label that has a known description.
 * Only targets main-metric rows (<p><strong>Label:</strong>), not sub-detail rows.
 * @param {string} html Raw HTML string from metrics.json data field
 * @returns {string} HTML string with tooltip superscripts injected
 */
function addSubmetricTooltips(html) {
  return html.replace(
    /<p(?! class)[^>]*><strong>([^<]+):<\/strong>/g,
    (match, label) => {
      const desc = SUBMETRIC_DESCRIPTIONS[label.trim()];
      if (!desc) return match;
      const sup = `<sup class="metric-help" tabindex="0" role="button" `
        + `aria-label="About ${escapeAttr(label.trim())}" `
        + `data-desc="${escapeAttr(desc)}">?</sup>`;
      return `<p><strong>${label}${sup}:`;
    }
  );
}

/**
 * Create and attach a single shared tooltip element to the document body.
 * Safe to call multiple times — only creates the element once.
 */
function initMetricTooltips() {
  if (document.getElementById('metric-tooltip')) return;
  const tt = document.createElement('div');
  tt.id = 'metric-tooltip';
  tt.setAttribute('role', 'tooltip');
  document.body.appendChild(tt);

  document.addEventListener('click', (e) => {
    if (!e.target.classList.contains('metric-help')) {
      tt.style.display = 'none';
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') tt.style.display = 'none';
  });
}

/**
 * Wire up click/keyboard handlers on every .metric-help element inside container.
 * @param {HTMLElement} container
 */
function attachTooltipHandlers(container) {
  initMetricTooltips();
  const tt = document.getElementById('metric-tooltip');

  container.querySelectorAll('.metric-help').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      tt.textContent = el.getAttribute('data-desc');
      tt.style.display = 'block';
      // Position above the icon; clamp to viewport left edge
      const rect = el.getBoundingClientRect();
      const ttW = tt.offsetWidth;
      const left = Math.max(8, rect.left + rect.width / 2 - ttW / 2);
      const top = rect.top - tt.offsetHeight - 10;
      tt.style.left = left + 'px';
      tt.style.top = top + 'px';
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.click();
      }
    });
  });
}

/////////////////////////////////////////////////////////
//////////// REPO LIST RENDER FUNCTIONS /////////////
/////////////////////////////////////////////////////////

function renderRepoListHeaderHtml() {
  // selectedCategoryIndex will be set to a valid number on initialization
  const category = catData[selectedCategoryIndex];
  REPO_HEADER_ELEMENT.innerHTML = `
    <img
      src="${window.config.baseUrl}${category.icon.path}"
      width="125"
      height="125"
      alt="${category.icon.alt}"
      title="${category.icon.alt}"
      loading="lazy"
    />
    <div class="title-description">
      <h2>${category.title}</h2>
      <p>${category.description.short}${category.description.long}</p>
    </div>
  `;
}

/**
 * The letter a repository is filed under in the A-Z jump bar.
 * @param {Object} repo item from allRepos
 * @returns {string} 'A' to 'Z', or '#' for anything else
 */
function repoLetter(repo) {
  const firstChar = repo.name.charAt(0).toUpperCase();
  return /[A-Z]/.test(firstChar) ? firstChar : '#';
}

/**
 * Render (or hide) the A-Z jump bar above the repo grid.
 * Only meaningful when the visible list is sorted alphabetically by name.
 * A letter's button turns to the page its first repository is on.
 * @param {Array} items the whole filtered, sorted repo list, not just this page
 * @param {boolean} isNameSort whether the current sort is by name
 */
function renderLetterJumpHtml(items, isNameSort) {
  if (!ELEMENT_LETTER_JUMP) return;
  if (!isNameSort || !items.length) {
    ELEMENT_LETTER_JUMP.innerHTML = '';
    ELEMENT_LETTER_JUMP.classList.add(HIDDEN_CLASS);
    return;
  }
  const firstIndex = new Map();
  items.forEach((repo, i) => {
    const letter = repoLetter(repo);
    if (!firstIndex.has(letter)) firstIndex.set(letter, i);
  });
  const letters = ['#', ...Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i))];
  ELEMENT_LETTER_JUMP.innerHTML = letters
    .map((letter) => `<button type="button" data-letter="${letter}" ${firstIndex.has(letter) ? '' : 'disabled'}>${letter}</button>`)
    .join('');
  ELEMENT_LETTER_JUMP.classList.remove(HIDDEN_CLASS);
  ELEMENT_LETTER_JUMP.querySelectorAll('button:not([disabled])').forEach((btn) => {
    btn.addEventListener('click', () => {
      const page = Math.floor(firstIndex.get(btn.dataset.letter) / pageSize) + 1;
      if (page !== currentPage) {
        currentPage = page;
        renderRepoListHtml();
      }
      document.getElementById(`letter-${btn.dataset.letter}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

/**
 * The repositories matching the search text and published checkbox, sorted.
 * @returns {{items: Array, hiddenUnpublished: number}} the list, and how many
 *   matching repositories the published checkbox hid
 */
function getVisibleRepos() {
  const matching = filterText ? allRepos.filter((repo) => repo.searchText.includes(filterText)) : allRepos;
  const items = matching.filter((repo) => !publishedOnly || repo.published !== false);
  const sortKey = orderProp === 'owner' ? 'ownerSortKey' : 'nameSortKey';
  items.sort((a, b) => (a[sortKey] < b[sortKey] ? -1 : a[sortKey] > b[sortKey] ? 1 : 0));
  return { items, hiddenUnpublished: matching.length - items.length };
}

/**
 * Page numbers to offer: the first, the last, and those near the current page,
 * with null where a run of pages is left out.
 * @param {number} page current page
 * @param {number} pageCount number of pages
 * @returns {Array<number|null>}
 */
function pageNumbers(page, pageCount) {
  const shown = new Set([1, pageCount]);
  for (let p = page - 2; p <= page + 2; p++) {
    if (p >= 1 && p <= pageCount) shown.add(p);
  }
  const sorted = [...shown].sort((a, b) => a - b);
  const result = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) result.push(null);
    result.push(p);
  });
  return result;
}

/**
 * Render the "Showing a–b of n" line and the page buttons below the grid.
 * @param {number} total number of repositories in the filtered list
 * @param {number} pageCount number of pages
 */
function renderPaginationHtml(total, pageCount) {
  if (!ELEMENT_PAGINATION) return;
  if (!total) {
    ELEMENT_PAGINATION.innerHTML = '';
    return;
  }
  const first = (currentPage - 1) * pageSize + 1;
  const last = Math.min(currentPage * pageSize, total);
  const summary = `<p class="catalog-pagination-summary">Showing ${first.toLocaleString()}–${last.toLocaleString()} of ${total.toLocaleString()}</p>`;
  if (pageCount <= 1) {
    ELEMENT_PAGINATION.innerHTML = summary;
    return;
  }
  const button = (page, label, ariaLabel, disabled) =>
    `<button type="button" data-page="${page}" aria-label="${ariaLabel}" ${disabled ? 'disabled' : ''}>${label}</button>`;
  const numbers = pageNumbers(currentPage, pageCount)
    .map((p) =>
      p === null
        ? '<span class="catalog-pagination-gap" aria-hidden="true">…</span>'
        : p === currentPage
          ? `<button type="button" aria-current="page" disabled>${p}</button>`
          : button(p, p, `Page ${p}`, false),
    )
    .join('');
  ELEMENT_PAGINATION.innerHTML = `
    ${summary}
    <div class="catalog-pagination-pages">
      ${button(currentPage - 1, '&lsaquo; Prev', 'Previous page', currentPage === 1)}
      ${numbers}
      ${button(currentPage + 1, 'Next &rsaquo;', 'Next page', currentPage === pageCount)}
    </div>
  `;
}

function renderRepoListHtml() {
  if (!allRepos.length) return; // still loading
  const { items, hiddenUnpublished } = getVisibleRepos();
  if (!items.length) {
    REPO_SECTION_ELEMENT.innerHTML = hiddenUnpublished
      ? `<p>${hiddenUnpublished} unpublished package${hiddenUnpublished > 1 ? 's' : ''} hidden.</p>`
      : '';
    renderLetterJumpHtml([], false); // remove shortcut bar if it was showing
    renderPaginationHtml(0, 0);
    return;
  }

  const pageCount = Math.ceil(items.length / pageSize);
  currentPage = Math.min(Math.max(currentPage, 1), pageCount);
  const pageItems = items.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const isNameSort = orderProp === 'name';
  renderLetterJumpHtml(items, isNameSort);
  renderPaginationHtml(items.length, pageCount);
  const seenLetters = new Set();

  REPO_SECTION_ELEMENT.innerHTML = pageItems
    .map((repo) => {
      let anchorId = '';
      if (isNameSort) {
        const letter = repoLetter(repo);
        if (!seenLetters.has(letter)) {
          seenLetters.add(letter);
          anchorId = `letter-${letter}`;
        }
      }
      return `
  <div class="catalog-grid-item" ${anchorId ? `id="${anchorId}"` : ''}>
    ${repo.published !== false ? '' : '<span class="fa fa-lock catalog-lock-icon" title="Not published" aria-label="Not published"></span>'}
    <a class="repoLink" data-repo="${encodeURIComponent(repo.nameWithOwner)}">
      <h3 class="text-center">
        <span title="Name">${repo.name}</span>
        <small><span title="Owner">${repo.owner}</span></small>
        <small><span title="Primary Language">${repo.language || '-'}</span></small>
      </h3>
    </a>
    ${repo.description ? `<p>${sanitizeHTML(repo.description)}</p>` : ''}

    <p class="stats text-center">
      <a href="${repo.gitUrl}" title="GitHub Repository">
        <span class="fa fa-github"></span>
      </a>

      ${spackDependenciesLink(repo)}
      ${
        repo.homepageUrl
          ? `
        <a href="${repo.homepageUrl}" title="Project Website">
          <span class="fa fa-globe"></span>
        </a>
      `
          : ''
      }
      ${
        repo.cdash
          ? `
          <a href="${repo.cdash}" title="CDash Testing Dashboard"><img src="${window.config.baseUrl}/assets/images/logos/cdash.svg" height="20" width="20" alt="CDash"></img></a>
          ${
            repo.clangTidyMetrics
              ? `<a href="${window.config.baseUrl}/explore/project-metrics/metrics/?repo=${encodeURIComponent(repo.nameWithOwner)}" title="Code Complexity Metrics"><span class="fa fa-bar-chart"></span></a>`
              : ''
          }
      `
          : ''
      }

    </p>
  </div>
  `;
    })
    .join('');
}

/**
 * Turn a repository's record (from catalogIndex.json or intReposInfo.json)
 * into the item the catalog list renders.
 * @param {string} key the record's key, owner/repo
 * @param {Object} info the record
 * @returns {Object}
 */
function toListItem(key, info) {
  const item = {
    nameWithOwner: info.nameWithOwner || key,
    name: info.name || key.split('/').pop(),
    description: info.description,
    owner: ownerLogin(info.owner),
    gitUrl: info.url,
    homepageUrl: info.homepageUrl,
    language: info.primaryLanguage ? info.primaryLanguage.name : '',
    published: info.published,
  };
  if (info.cdash) item.cdash = info.cdash;
  if (info.clangTidyMetrics) item.clangTidyMetrics = info.clangTidyMetrics;
  if ('spackPackage' in info) item.spackPackage = info.spackPackage;
  // Worked out once here rather than on every keystroke and re-sort.
  item.searchText = [item.name, item.owner, item.language, item.description, item.nameWithOwner]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();
  item.nameSortKey = item.name.toLowerCase();
  item.ownerSortKey = (item.owner || '').toLowerCase();
  return item;
}

/**
 * Load the catalog list: catalogIndex.json, which the Pages workflow writes
 * (.github/scripts/build_catalog_data.py), or without it, as in a local
 * build, the full intReposInfo.json.
 * @returns {Promise<Array>} items for allRepos
 */
function loadRepoIndex() {
  const dataDir = `${window.config.baseUrl}/explore/github-data`;
  const load = (file) =>
    fetch(`${dataDir}/${file}`).then((res) => (res.ok ? res.json() : Promise.reject(new Error(`${file}: ${res.status}`))));
  return load('catalogIndex.json')
    .catch(() => load('intReposInfo.json'))
    .then((json) => Object.entries(json.data).map(([key, info]) => toListItem(key, info)));
}

/**
 * Call when the user updates category (either through the UI or through the browser)
 *
 * @param {number} categoryIdx selected index of the category
 */
function onCategoryUpdate(categoryIdx) {
  selectedCategoryIndex = categoryIdx;
  // Show welcome text only for "All Software" category (index 0)
  if (ELEMENT_WELCOME_TEXT) {
    if (categoryIdx === 0) {
      ELEMENT_WELCOME_TEXT.classList.remove(HIDDEN_CLASS);
    } else {
      ELEMENT_WELCOME_TEXT.classList.add(HIDDEN_CLASS);
    }
  }
  renderRepoListHeaderHtml();
  renderRepoListHtml();
}

////////////////////////////////////////////////
///////////// MAIN UPDATE FUNCTIONS /////////////
////////////////////////////////////////////////

function showCategoryList() {
  setTimeout(() => window.scrollTo({ top: 0, behavior: 'auto' }), 0);
  ELEMENTS_ONLY_LIST.forEach((ele) => ele.classList.remove(HIDDEN_CLASS));
  ELEMENTS_ONLY_SINGLE_REPO.forEach((ele) => ele.classList.add(HIDDEN_CLASS));
}

function showSingleRepo() {
  setTimeout(() => window.scrollTo({ top: 0, behavior: 'auto' }), 0);
  ELEMENTS_ONLY_SINGLE_REPO.forEach((ele) => ele.classList.remove(HIDDEN_CLASS));
  ELEMENTS_ONLY_LIST.forEach((ele) => ele.classList.add(HIDDEN_CLASS));
}

/**
 * Show a login form for an unpublished package; call onUnlock once the
 * entered password matches.
 *
 * This is a courtesy gate, not access control: the site is static, so the
 * metrics.json behind it (and the hash checked here) can be fetched directly.
 *
 * @param {string} repoName repository name (owner/repo format)
 * @param {string|undefined} passwordHash hex SHA-256 of the package's password
 * @param {Function} onUnlock renders the package page
 */
function renderWithPassword(repoName, passwordHash, onUnlock) {
  ELEMENT_SINGLE_REPO_TARGET.innerHTML = `
      <div id="authn_content" class="authn-content">
      <div class="authn-page">
        <div class="authn-form">
          <div class="authn-instructions">
            <p class="authn-title">Login Required</p>
            <p>This page has not yet been made public. Please login to continue.</p>
          </div>
          <hr class="authn-hr" />

          <p id="authn-error" class="authn-error" hidden></p>
          <form id="authn-form" action="#" method="post">
            <input
              id="authn-password"
              type="password"
              name="password"
              placeholder="Password"
              autofocus
            />

            <label
              id="authn-remember-label"
              class="authn-remember"
            >
              <input id="authn-remember" type="checkbox" name="remember" />
              Remember me
            </label>

            <input
              type="submit"
              class="authn-login-button"
              value="Login"
            />
          </form>
        </div>
      </div>
    </div>
      `;
    document
        .getElementById("authn-form")
        .addEventListener("submit", async function (e) {
          e.preventDefault();

          const password = document.getElementById(
              "authn-password"
            ).value,
            isRememberChecked = document.getElementById(
              "authn-remember"
            ).checked;

          const error = document.getElementById("authn-error");
          if (!passwordHash) {
            error.textContent = "No password has been set for this package yet.";
            error.hidden = false;
            return;
          }
          if (await checkPassword(password, passwordHash)) {
            rememberUnlock(repoName, passwordHash, isRememberChecked);
            onUnlock();
          } else {
            error.textContent = "Incorrect password.";
            error.hidden = false;
          }
        });
}

/**
 *
 * User has selected a visible repository. If user selects empty repository, render category list instead.
 *
 * @param {string} newValue the next repo to change
 * @param {boolean} shouldPushState Set to true the first time the user navigates to the catalog, or navigates from history.
 *   Leave as false or undefined if the user triggers a click event.
 *
 */
function setVisibleRepo(newValue, shouldPushState) {
  visibleRepo = newValue;
  if (!visibleRepo) {
    if (!hasUserVisitedCategoryListPageYet) {
      hasUserVisitedCategoryListPageYet = true;
      renderRepoListHeaderHtml();
      REPO_SECTION_ELEMENT.innerHTML = '<p>Loading packages…</p>';
      loadRepoIndex()
        .then((repos) => {
          allRepos = repos;
          renderRepoListHtml();
        })
        .catch((err) => {
          console.error('Could not load the catalog', err);
          REPO_SECTION_ELEMENT.innerHTML = '<p>Error loading repositories.</p>';
        });
    }
    showCategoryList();
  } else {
    renderSingleRepo(decodeURIComponent(visibleRepo));
    showSingleRepo();
  }
  if (!shouldPushState) {
    window.history.pushState(
      { categoryIndex: selectedCategoryIndex, repo: visibleRepo },
      '',
      `?category=${catData[selectedCategoryIndex].urlParam}&repo=${visibleRepo}`,
    );
  }
}

/**
 *
 * Check if password matches a package's password hash
 *
 * @param {string} password the password to check
 * @param {string} passwordHash hex SHA-256 of the expected password
 * @returns {Promise<boolean>}
 *
 */
async function checkPassword(password, passwordHash) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return hex === String(passwordHash).toLowerCase();
}

const UNLOCK_KEY_PREFIX = 'authn-unlocked:';

/**
 * Whether this package was already unlocked in this browser. The stored value
 * is the hash that was matched, so changing a package's password locks it again.
 *
 * @param {string} repoName repository name (owner/repo format)
 * @param {string|undefined} passwordHash the package's current password hash
 */
function isUnlocked(repoName, passwordHash) {
  if (!passwordHash) {
    return false;
  }
  for (const storage of ['sessionStorage', 'localStorage']) {
    try {
      if (window[storage].getItem(UNLOCK_KEY_PREFIX + repoName) === passwordHash) {
        return true;
      }
    } catch (e) {
      // Storage unavailable (private browsing, blocked site data): ask again.
    }
  }
  return false;
}

/**
 * Remember an unlock for this tab, or across visits when "Remember me" is checked.
 *
 * @param {string} repoName repository name (owner/repo format)
 * @param {string} passwordHash the hash that was matched
 * @param {boolean} remember keep the unlock after the browser is closed
 */
function rememberUnlock(repoName, passwordHash, remember) {
  try {
    window[remember ? 'localStorage' : 'sessionStorage'].setItem(UNLOCK_KEY_PREFIX + repoName, passwordHash);
  } catch (e) {
    // Storage unavailable: the page still unlocks, just not on the next visit.
  }
}

/////////////////////////////////////////////////////////////////
////////////////////// INIT /////////////////////////////////////
/////////////////////////////////////////////////////////////////

// Sets initial category page
const repoFromUrl = new URLSearchParams(window.location.search).get('repo') || '';
setVisibleRepo(repoFromUrl, true);

////////////////////////////////////////////////////////////////
//////////////////////// EVENT LISTENERS ///////////////////////
////////////////////////////////////////////////////////////////

// searching
document.getElementById('searchText').addEventListener('input', (e) => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    filterText = e.target.value.toLowerCase();
    currentPage = 1;
    renderRepoListHtml();
  }, SEARCH_DELAY_MS);
});

// sorting
document.getElementById('orderProp').addEventListener('change', (e) => {
  orderProp = e.target.value;
  currentPage = 1;
  renderRepoListHtml();
});

// Show published only
document.getElementById('publishedOnly').addEventListener('change', (e) => {
  publishedOnly = e.target.checked;
  currentPage = 1;
  renderRepoListHtml();
});

// repositories per page
document.getElementById('pageSize').addEventListener('change', (e) => {
  // Keep the first repository on screen in view on the new page size.
  const firstShown = (currentPage - 1) * pageSize;
  pageSize = Number(e.target.value);
  currentPage = Math.floor(firstShown / pageSize) + 1;
  renderRepoListHtml();
});

// page buttons
ELEMENT_PAGINATION.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-page]');
  if (!btn || btn.disabled) return;
  currentPage = Number(btn.dataset.page);
  renderRepoListHtml();
  REPO_SECTION_ELEMENT.scrollIntoView({ behavior: 'auto', block: 'start' });
});

// opening a repository from the list
REPO_SECTION_ELEMENT.addEventListener('click', (e) => {
  const link = e.target.closest('a.repoLink');
  if (link) setVisibleRepo(link.dataset.repo);
});

// back button on category list
document.getElementById('category-list-btn').addEventListener('click', () => {
  setVisibleRepo('');
});

// user presses back/forward buttons on their browser
window.addEventListener('popstate', (e) => {
  const oldRepoState = e.state?.repo;
  const hasOldRepoState = !!oldRepoState;
  if (!hasOldRepoState || oldRepoState !== visibleRepo) {
    setVisibleRepo(hasOldRepoState ? oldRepoState : '', true);
  }

  const oldCategoryState = e.state?.categoryIndex;
  const hasOldCategoryState = typeof oldCategoryState === 'number';
  if (!hasOldCategoryState || oldCategoryState !== selectedCategoryIndex) {
    onCategoryUpdate(hasOldCategoryState ? oldCategoryState : 0);
  }
});
