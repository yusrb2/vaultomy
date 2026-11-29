import gsap from 'gsap';

export function animateUnlockTransition(
  lockEl: HTMLElement,
  workspaceEl: HTMLElement
): void {
  gsap.killTweensOf([lockEl, workspaceEl]);
  gsap.to(lockEl, {
    opacity: 0,
    y: -12,
    duration: 0.22,
    ease: 'power3.in',
    onComplete: () => {
      lockEl.classList.add('hidden');
      lockEl.style.opacity = '';
      lockEl.style.transform = '';
      workspaceEl.classList.remove('hidden');
      gsap.fromTo(
        workspaceEl,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.28, ease: 'power3.out', clearProps: 'transform,opacity' }
      );
    },
  });
}

export function animateLockTransition(
  workspaceEl: HTMLElement,
  lockEl: HTMLElement
): void {
  gsap.killTweensOf([lockEl, workspaceEl]);
  workspaceEl.classList.add('hidden');
  lockEl.classList.remove('hidden');
  gsap.fromTo(
    lockEl,
    { opacity: 0, y: 8 },
    { opacity: 1, y: 0, duration: 0.24, ease: 'power3.out', clearProps: 'transform,opacity' }
  );
}

export function animateRedactReveal(curtainEl: HTMLElement): void {
  gsap.killTweensOf(curtainEl);
  gsap.to(curtainEl, {
    scaleX: 0,
    duration: 0.24,
    ease: 'expo.out',
    onComplete: () => {
      curtainEl.setAttribute('aria-hidden', 'true');
    },
  });
}

export function animateRedactHide(curtainEl: HTMLElement): void {
  gsap.killTweensOf(curtainEl);
  curtainEl.removeAttribute('aria-hidden');
  gsap.to(curtainEl, {
    scaleX: 1,
    duration: 0.2,
    ease: 'power3.inOut',
  });
}

export function animateModalIn(panelEl: HTMLElement): void {
  gsap.killTweensOf(panelEl);
  gsap.fromTo(
    panelEl,
    { opacity: 0, y: 10 },
    { opacity: 1, y: 0, duration: 0.22, ease: 'power3.out', clearProps: 'transform,opacity' }
  );
}

export function animateBottomSheetIn(panelEl: HTMLElement): void {
  gsap.killTweensOf(panelEl);
  gsap.fromTo(
    panelEl,
    { opacity: 0, y: 44 },
    { opacity: 1, y: 0, duration: 0.24, ease: 'power3.out', clearProps: 'transform,opacity' }
  );
}
