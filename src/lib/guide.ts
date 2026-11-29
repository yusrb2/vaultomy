import { animateBottomSheetIn, animateRedactHide, animateRedactReveal } from './animations';
import { getDict, onLangChange } from './i18n';
import { triggerHaptic } from './platform';

function isElementVisible(el: HTMLElement | null): el is HTMLElement {
  if (!el) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function resolveTarget(stepIndex: number): HTMLElement | null {
  if (stepIndex === 0) {
    const lockVisible = !document.getElementById('lock-screen')?.classList.contains('hidden');
    if (lockVisible) {
      return document.getElementById('master-passphrase');
    }
    return document.getElementById('lock-vault-btn');
  }
  if (stepIndex === 1) {
    const emptyFirst = document.getElementById('empty-add-first-btn');
    if (isElementVisible(emptyFirst)) return emptyFirst;
    const fab = document.getElementById('fab-add-entry-btn');
    if (isElementVisible(fab)) return fab;
    return document.getElementById('unlock-submit-btn');
  }
  if (stepIndex === 2) {
    const firstPeek = document.querySelector<HTMLElement>('[data-action="peek"]');
    if (isElementVisible(firstPeek)) return firstPeek;
    const emptyCard = document.getElementById('vault-empty-state');
    if (isElementVisible(emptyCard)) return emptyCard;
    return document.getElementById('unlock-form');
  }
  const ecoBtn = document.getElementById('open-ecosystem-btn');
  if (isElementVisible(ecoBtn)) return ecoBtn;
  return document.querySelector<HTMLElement>('[data-app-id="yusrb2-os"]');
}

export function initInteractiveGuide(): {
  openGuide: (startStep?: number) => void;
  closeGuide: () => void;
} {
  const overlay = document.getElementById('interactive-guide-overlay') as HTMLElement;
  const fallbackBackdrop = document.getElementById('guide-backdrop-fallback') as HTMLElement;
  const spotlightBox = document.getElementById('guide-spotlight-box') as HTMLElement;
  const guideCard = document.getElementById('guide-card') as HTMLElement;
  const stepCounter = document.getElementById('guide-step-counter') as HTMLElement;
  const stepTitle = document.getElementById('guide-step-title') as HTMLElement;
  const stepBody = document.getElementById('guide-step-body') as HTMLElement;
  const demoWrap = document.getElementById('guide-demo-strip-wrap') as HTMLElement;
  const demoCurtain = document.getElementById('guide-demo-curtain') as HTMLElement;
  const demoPeekBtn = document.getElementById('guide-demo-peek-btn') as HTMLButtonElement;
  const demoPeekLabel = document.getElementById('guide-demo-peek-label') as HTMLElement;

  const closeBtn = document.getElementById('guide-close-btn') as HTMLButtonElement;
  const skipBtn = document.getElementById('guide-skip-btn') as HTMLButtonElement;
  const prevBtn = document.getElementById('guide-prev-btn') as HTMLButtonElement;
  const nextBtn = document.getElementById('guide-next-btn') as HTMLButtonElement;
  const nextLabel = document.getElementById('guide-next-label') as HTMLElement;

  let currentStep = 0;
  let demoOpen = false;
  let demoTimer: number | null = null;

  function resetDemoStrip(): void {
    if (demoTimer !== null) {
      window.clearTimeout(demoTimer);
      demoTimer = null;
    }
    demoOpen = false;
    animateRedactHide(demoCurtain);
    demoPeekLabel.textContent = getDict().common.peek;
  }

  function updateSpotlightPosition(): void {
    if (overlay.classList.contains('hidden')) return;
    const target = resolveTarget(currentStep);
    if (!isElementVisible(target)) {
      spotlightBox.classList.add('hidden');
      fallbackBackdrop.classList.remove('hidden');
      return;
    }

    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const rect = target.getBoundingClientRect();
    const pad = 6;
    spotlightBox.style.top = `${Math.max(4, rect.top - pad)}px`;
    spotlightBox.style.left = `${Math.max(4, rect.left - pad)}px`;
    spotlightBox.style.width = `${rect.width + pad * 2}px`;
    spotlightBox.style.height = `${rect.height + pad * 2}px`;
    spotlightBox.classList.remove('hidden');
    fallbackBackdrop.classList.add('hidden');
  }

  function renderStep(): void {
    const dict = getDict();
    const step = dict.guide.steps[currentStep] ?? dict.guide.steps[0];
    stepCounter.textContent = `${currentStep + 1} / ${dict.guide.steps.length}`;
    stepTitle.textContent = step.title;
    stepBody.textContent = step.body;

    demoWrap.classList.toggle('hidden', currentStep !== 2);
    if (currentStep !== 2) {
      resetDemoStrip();
    } else {
      demoPeekLabel.textContent = demoOpen ? dict.common.hide : dict.common.peek;
    }

    prevBtn.disabled = currentStep === 0;
    const isLast = currentStep === dict.guide.steps.length - 1;
    nextLabel.textContent = isLast ? dict.common.done : dict.common.next;

    window.requestAnimationFrame(updateSpotlightPosition);
  }

  function openGuide(startStep = 0): void {
    currentStep = Math.max(0, Math.min(3, startStep));
    resetDemoStrip();
    overlay.classList.remove('hidden');
    renderStep();
    animateBottomSheetIn(guideCard);
  }

  function closeGuide(): void {
    resetDemoStrip();
    overlay.classList.add('hidden');
  }

  demoPeekBtn.addEventListener('click', () => {
    const dict = getDict();
    void triggerHaptic('light');
    if (demoOpen) {
      resetDemoStrip();
      return;
    }
    demoOpen = true;
    animateRedactReveal(demoCurtain);
    demoPeekLabel.textContent = dict.common.hide;
    demoTimer = window.setTimeout(() => {
      resetDemoStrip();
    }, 4500);
  });

  prevBtn.addEventListener('click', () => {
    if (currentStep > 0) {
      currentStep -= 1;
      renderStep();
    }
  });

  nextBtn.addEventListener('click', () => {
    const total = getDict().guide.steps.length;
    if (currentStep < total - 1) {
      currentStep += 1;
      renderStep();
    } else {
      closeGuide();
    }
  });

  closeBtn.addEventListener('click', closeGuide);
  skipBtn.addEventListener('click', closeGuide);

  window.addEventListener('resize', updateSpotlightPosition);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !overlay.classList.contains('hidden')) {
      closeGuide();
    }
  });

  onLangChange(() => {
    if (!overlay.classList.contains('hidden')) {
      renderStep();
    }
  });

  return { openGuide, closeGuide };
}
