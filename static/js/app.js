// State Management
let allUpdates = [];
let filteredUpdates = [];
let currentFilter = 'all';
let currentSearchQuery = '';
let activeSelectedNoteId = null;

// DOM Elements
const notesGrid = document.getElementById('notesGrid');
const loadingState = document.getElementById('loadingState');
const errorState = document.getElementById('errorState');
const errorMessage = document.getElementById('errorMessage');
const emptyState = document.getElementById('emptyState');
const feedStatus = document.getElementById('feedStatus');
const btnRefresh = document.getElementById('btnRefresh');
const refreshIcon = document.getElementById('refreshIcon');
const btnThemeToggle = document.getElementById('btnThemeToggle');
const txtSearch = document.getElementById('txtSearch');
const btnClearSearch = document.getElementById('btnClearSearch');
const filterChips = document.getElementById('filterChips');
const statTotal = document.getElementById('statTotal');
const statLatestDate = document.getElementById('statLatestDate');

// Modal Elements
const tweetModal = document.getElementById('tweetModal');
const btnCloseModal = document.getElementById('btnCloseModal');
const tweetTextarea = document.getElementById('tweetTextarea');
const tweetLinkPreview = document.getElementById('tweetLinkPreview');
const charCount = document.getElementById('charCount');
const charProgress = document.getElementById('charProgress');
const btnCopyTweet = document.getElementById('btnCopyTweet');
const btnPublishTweet = document.getElementById('btnPublishTweet');

// SVG Ring Circumference Setup
const CIRCUMFERENCE = 2 * Math.PI * 8; // r = 8

// Initial load
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  fetchReleaseNotes();
  setupEventListeners();
});

// Theme Management
function initTheme() {
  const savedTheme = localStorage.getItem('theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);
  updateThemeIcon(savedTheme);
}

function toggleTheme() {
  const currentTheme = document.documentElement.getAttribute('data-theme');
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', newTheme);
  localStorage.setItem('theme', newTheme);
  updateThemeIcon(newTheme);
  showToast(`Switched to ${newTheme} mode`, 'info');
}

function updateThemeIcon(theme) {
  const icon = btnThemeToggle.querySelector('i');
  if (theme === 'dark') {
    icon.className = 'fa-solid fa-sun';
  } else {
    icon.className = 'fa-solid fa-moon';
  }
}

// Fetch and Parse RSS Feed
async function fetchReleaseNotes() {
  showLoading(true);
  updateSyncStatus('syncing', 'Syncing...');
  
  try {
    const response = await fetch('/api/release-notes');
    if (!response.ok) {
      const errData = await response.json();
      throw new Error(errData.message || 'HTTP error fetching notes');
    }
    
    const data = await response.json();
    if (data.status === 'success') {
      processFeedData(data.entries);
      updateSyncStatus('online', 'Connected');
      showLoading(false);
      showToast('Release notes synced successfully', 'success');
    } else {
      throw new Error(data.message || 'Error syncing data');
    }
  } catch (error) {
    console.error('Fetch error:', error);
    updateSyncStatus('error', 'Offline');
    showError(error.message);
  }
}

// Process Feed Entries: Splits daily entries by H3 tags into individual updates
function processFeedData(entries) {
  allUpdates = [];
  const parser = new DOMParser();
  
  entries.forEach((entry, entryIndex) => {
    const doc = parser.parseFromString(entry.content, 'text/html');
    const children = Array.from(doc.body.childNodes);
    
    let currentCategory = 'Announcement'; // Default fallback category
    let currentElements = [];
    
    const pushCurrentUpdate = () => {
      if (currentElements.length > 0) {
        // Create wrapper
        const tempDiv = document.createElement('div');
        currentElements.forEach(el => tempDiv.appendChild(el.cloneNode(true)));
        
        const textContent = tempDiv.innerText.trim();
        const htmlContent = tempDiv.innerHTML.trim();
        
        // Generate a clean category label and key
        let catLabel = currentCategory.trim();
        let catKey = catLabel.toLowerCase();
        
        // Map common variations to main categories
        if (catKey.includes('feature')) {
          catKey = 'feature';
          catLabel = 'Feature';
        } else if (catKey.includes('change')) {
          catKey = 'change';
          catLabel = 'Change';
        } else if (catKey.includes('deprecat')) {
          catKey = 'deprecation';
          catLabel = 'Deprecation';
        } else if (catKey.includes('issue') || catKey.includes('fix')) {
          catKey = 'issue';
          catLabel = 'Issue';
        } else {
          // Keep as is or default to Announcement
          if (!['announcement'].includes(catKey)) {
            catKey = 'announcement';
            catLabel = 'Announcement';
          }
        }
        
        allUpdates.push({
          id: `update-${entryIndex}-${allUpdates.length}`,
          date: entry.title, // e.g. June 17, 2026
          category: catKey,
          categoryLabel: catLabel,
          html: htmlContent,
          text: textContent,
          link: entry.link
        });
        
        currentElements = [];
      }
    };
    
    // Check if there are any H3 headers. If not, treat whole entry as one Announcement
    const hasH3 = children.some(el => el.nodeType === Node.ELEMENT_NODE && el.tagName === 'H3');
    
    if (!hasH3) {
      currentElements = children;
      pushCurrentUpdate();
    } else {
      children.forEach(node => {
        if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'H3') {
          pushCurrentUpdate();
          currentCategory = node.textContent.trim();
        } else {
          currentElements.push(node);
        }
      });
      pushCurrentUpdate();
    }
  });
  
  // Update stats
  statTotal.textContent = allUpdates.length;
  if (allUpdates.length > 0) {
    statLatestDate.textContent = allUpdates[0].date;
  }
  
  // Calculate category counts
  updateCounts();
  
  // Filter and display
  applyFiltersAndRender();
}

// Update filter counts
function updateCounts() {
  const counts = {
    all: allUpdates.length,
    feature: 0,
    change: 0,
    deprecation: 0,
    issue: 0,
    announcement: 0
  };
  
  allUpdates.forEach(upd => {
    if (counts.hasOwnProperty(upd.category)) {
      counts[upd.category]++;
    }
  });
  
  Object.keys(counts).forEach(key => {
    const el = document.getElementById(`count-${key}`);
    if (el) el.textContent = counts[key];
  });
}

// Render dynamic cards
function renderNotes() {
  notesGrid.innerHTML = '';
  
  if (filteredUpdates.length === 0) {
    emptyState.style.display = 'flex';
    notesGrid.style.display = 'none';
    return;
  }
  
  emptyState.style.display = 'none';
  notesGrid.style.display = 'grid';
  
  filteredUpdates.forEach(upd => {
    const card = document.createElement('article');
    card.className = `note-card ${activeSelectedNoteId === upd.id ? 'active-selected' : ''}`;
    card.setAttribute('data-id', upd.id);
    card.style.setProperty('--card-accent', `var(--badge-${upd.category}-text)`);
    
    // Header
    const header = document.createElement('div');
    header.className = 'card-header';
    header.innerHTML = `
      <span class="card-type-badge" style="--badge-bg: var(--badge-${upd.category}-bg); --badge-text: var(--badge-${upd.category}-text);">
        ${upd.categoryLabel}
      </span>
      <div class="card-meta">
        <span class="card-date">${upd.date}</span>
        <a href="${upd.link}" target="_blank" rel="noopener noreferrer" class="card-permalink" title="View official release notes">
          <i class="fa-solid fa-arrow-up-right-from-square"></i>
        </a>
      </div>
    `;
    
    // Body
    const body = document.createElement('div');
    body.className = 'card-body';
    body.innerHTML = upd.html;
    
    // Footer Actions
    const footer = document.createElement('div');
    footer.className = 'card-footer';
    
    const btnShare = document.createElement('button');
    btnShare.className = 'btn btn-primary btn-card btn-tweet';
    btnShare.innerHTML = `<i class="fa-brands fa-x-twitter"></i> Tweet This`;
    btnShare.onclick = (e) => {
      e.stopPropagation();
      openTweetModal(upd);
    };
    
    const btnCopy = document.createElement('button');
    btnCopy.className = 'btn btn-secondary btn-card';
    btnCopy.innerHTML = `<i class="fa-solid fa-link"></i> Link`;
    btnCopy.onclick = (e) => {
      e.stopPropagation();
      copyToClipboard(upd.link, 'Release note link copied to clipboard!');
    };
    
    footer.appendChild(btnCopy);
    footer.appendChild(btnShare);
    
    card.appendChild(header);
    card.appendChild(body);
    card.appendChild(footer);
    
    // Card select selection
    card.onclick = () => {
      selectCard(upd.id);
    };
    
    notesGrid.appendChild(card);
  });
}

function selectCard(id) {
  if (activeSelectedNoteId === id) {
    activeSelectedNoteId = null;
  } else {
    activeSelectedNoteId = id;
  }
  
  // Re-render to show correct active outline
  document.querySelectorAll('.note-card').forEach(card => {
    const cardId = card.getAttribute('data-id');
    if (cardId === activeSelectedNoteId) {
      card.classList.add('active-selected');
    } else {
      card.classList.remove('active-selected');
    }
  });
}

// Filter and Search Combination
function applyFiltersAndRender() {
  filteredUpdates = allUpdates.filter(upd => {
    // Filter check
    const matchesFilter = currentFilter === 'all' || upd.category === currentFilter;
    
    // Search check
    const matchesSearch = !currentSearchQuery || 
      upd.text.toLowerCase().includes(currentSearchQuery) || 
      upd.date.toLowerCase().includes(currentSearchQuery) ||
      upd.categoryLabel.toLowerCase().includes(currentSearchQuery);
      
    return matchesFilter && matchesSearch;
  });
  
  renderNotes();
}

// Open Tweet Composer Modal
function openTweetModal(update) {
  // Construct draft
  // Prefix: 📢 BigQuery Feature:
  // Suffix: #BigQuery #GoogleCloud {link}
  // Max length is 280.
  const prefix = `📢 BigQuery ${update.categoryLabel} (${update.date}): `;
  const hashtags = ` #BigQuery #GoogleCloud`;
  const link = update.link;
  
  // URLs on Twitter are shortened to t.co which consumes exactly 23 characters
  const estimatedUrlLen = 23;
  const reservedLength = prefix.length + hashtags.length + estimatedUrlLen + 2; // spaces
  const maxTextLength = 280 - reservedLength;
  
  let bodyText = update.text;
  if (bodyText.length > maxTextLength) {
    bodyText = bodyText.substring(0, maxTextLength - 3) + '...';
  }
  
  const draftContent = `${prefix}${bodyText}${hashtags}\n\n${link}`;
  tweetTextarea.value = draftContent;
  tweetLinkPreview.textContent = link;
  tweetLinkPreview.href = link;
  
  // Open modal
  tweetModal.style.display = 'flex';
  setTimeout(() => {
    tweetModal.classList.add('open');
    tweetTextarea.focus();
    updateCharCount();
  }, 10);
}

function closeTweetModal() {
  tweetModal.classList.remove('open');
  setTimeout(() => {
    tweetModal.style.display = 'none';
  }, 250);
}

// Character Counter and Progress Ring
function updateCharCount() {
  const text = tweetTextarea.value;
  // Replace HTTP URLs with a 23-char mockup to match X's t.co length estimation
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const estimatedString = text.replace(urlRegex, "12345678901234567890123");
  const count = estimatedString.length;
  
  charCount.textContent = count;
  
  // SVG Ring Offset
  const percent = Math.min(100, (count / 280) * 100);
  const offset = CIRCUMFERENCE - (percent / 100) * CIRCUMFERENCE;
  charProgress.style.strokeDashoffset = offset;
  
  // Colors & Alert States
  const counterParent = document.querySelector('.character-counter');
  if (count > 280) {
    counterParent.className = 'character-counter error';
    charProgress.style.stroke = 'var(--badge-deprecation-text)';
  } else if (count > 250) {
    counterParent.className = 'character-counter warning';
    charProgress.style.stroke = 'var(--badge-change-text)';
  } else {
    counterParent.className = 'character-counter';
    charProgress.style.stroke = 'var(--primary-color)';
  }
  
  // Disable button if text is empty or exceeds limit
  btnPublishTweet.disabled = count === 0 || count > 280;
}

// Copy to Clipboard Utility
function copyToClipboard(text, successMsg) {
  navigator.clipboard.writeText(text).then(() => {
    showToast(successMsg, 'success');
  }).catch(err => {
    console.error('Clipboard copy failed:', err);
    showToast('Failed to copy. Please manually copy the text.', 'error');
  });
}

// Toast Notifications
function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  let icon = 'fa-circle-check';
  if (type === 'error') icon = 'fa-circle-exclamation';
  if (type === 'info') icon = 'fa-circle-info';
  
  toast.innerHTML = `
    <i class="fa-solid ${icon}"></i>
    <span>${message}</span>
  `;
  
  container.appendChild(toast);
  
  // Remove toast after animation
  setTimeout(() => {
    toast.classList.add('fade-out');
    toast.addEventListener('animationend', () => {
      toast.remove();
    });
  }, 4000);
}

// Event Listeners Configuration
function setupEventListeners() {
  // Theme Toggle
  btnThemeToggle.addEventListener('click', toggleTheme);
  
  // Refresh Feed
  btnRefresh.addEventListener('click', () => {
    if (!refreshIcon.classList.contains('spinning')) {
      refreshIcon.classList.add('spinning');
      fetchReleaseNotes();
    }
  });
  
  // Search inputs
  txtSearch.addEventListener('input', (e) => {
    currentSearchQuery = e.target.value.trim().toLowerCase();
    btnClearSearch.style.display = currentSearchQuery ? 'block' : 'none';
    applyFiltersAndRender();
  });
  
  btnClearSearch.addEventListener('click', () => {
    txtSearch.value = '';
    currentSearchQuery = '';
    btnClearSearch.style.display = 'none';
    applyFiltersAndRender();
    txtSearch.focus();
  });
  
  // Reset Filters button
  document.getElementById('btnResetFilters').addEventListener('click', () => {
    txtSearch.value = '';
    currentSearchQuery = '';
    btnClearSearch.style.display = 'none';
    
    // Reset chip selection
    document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
    document.querySelector('.chip[data-filter="all"]').classList.add('active');
    currentFilter = 'all';
    
    applyFiltersAndRender();
  });
  
  // Retry Error Connection button
  document.getElementById('btnRetry').addEventListener('click', fetchReleaseNotes);
  
  // Filter Chips clicks
  filterChips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    
    document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    
    currentFilter = chip.getAttribute('data-filter');
    applyFiltersAndRender();
  });
  
  // Modal close trigger
  btnCloseModal.addEventListener('click', closeTweetModal);
  
  tweetModal.addEventListener('click', (e) => {
    if (e.target === tweetModal) {
      closeTweetModal();
    }
  });
  
  // Tweet composer listener
  tweetTextarea.addEventListener('input', updateCharCount);
  
  // Modal Footer buttons
  btnCopyTweet.addEventListener('click', () => {
    copyToClipboard(tweetTextarea.value, 'Tweet draft copied to clipboard!');
  });
  
  btnPublishTweet.addEventListener('click', () => {
    const text = tweetTextarea.value;
    const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(tweetUrl, '_blank', 'width=550,height=420,referrerpolicy=no-referrer');
    closeTweetModal();
    showToast('Redirected to Twitter / X!', 'success');
  });
}

// UI Loader Helper
function showLoading(isLoading) {
  if (isLoading) {
    loadingState.style.display = 'flex';
    errorState.style.display = 'none';
    emptyState.style.display = 'none';
    notesGrid.style.display = 'none';
    refreshIcon.classList.add('spinning');
  } else {
    loadingState.style.display = 'none';
    refreshIcon.classList.remove('spinning');
  }
}

// UI Error Helper
function showError(msg) {
  loadingState.style.display = 'none';
  notesGrid.style.display = 'none';
  emptyState.style.display = 'none';
  
  errorMessage.textContent = msg || 'An error occurred while synchronizing release notes.';
  errorState.style.display = 'flex';
  refreshIcon.classList.remove('spinning');
}

// UI Status Badge Helper
function updateSyncStatus(status, text) {
  const indicator = feedStatus.querySelector('.status-indicator');
  const label = feedStatus.querySelector('.status-text');
  
  indicator.className = `status-indicator ${status}`;
  label.textContent = text;
}
