'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { HomeHeader } from './HomeHeader';
import { HomeHero } from './HomeHero';
import { TrustSection, ProblemSolutionSection, ServicesSection } from './SectionsA';
import { HowItWorksSection, ShowcaseSection, WhyChooseSection } from './SectionsB';
import { OrderFlowSection, PricingSection, IndustriesSection } from './SectionsC';
import { DeveloperApiSection } from './DeveloperApiSection';
import { TestimonialsSection, FaqSection, CtaSection, HomeFooter } from './SectionsD';

const AuthModal = dynamic(
  () => import('../components/modals/AuthModal').then((m) => m.AuthModal),
  { ssr: false },
);

const MerchantRegisterModal = dynamic(
  () => import('../components/modals/MerchantRegisterModal').then((m) => m.MerchantRegisterModal),
  { ssr: false },
);

export function MarketingPageClient() {
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);

  const openLogin = () => setIsAuthModalOpen(true);
  const openRegister = () => setIsRegisterModalOpen(true);

  return (
    <div className="flex min-h-screen flex-col bg-white text-navy-800 dark:bg-navy-950 dark:text-white selection:bg-orange-500 selection:text-white">
      <HomeHeader onOpenLogin={openLogin} onOpenRegister={openRegister} />
      <main>
        <HomeHero onOpenRegister={openRegister} onOpenLogin={openLogin} />
        <TrustSection />
        <ProblemSolutionSection />
        <ServicesSection onOpenRegister={openRegister} />
        <HowItWorksSection />
        <ShowcaseSection />
        <WhyChooseSection />
        <OrderFlowSection />
        <PricingSection onOpenRegister={openRegister} />
        <IndustriesSection />
        <DeveloperApiSection />
        <TestimonialsSection />
        <FaqSection />
        <CtaSection onOpenRegister={openRegister} />
      </main>
      <HomeFooter onOpenLogin={openLogin} onOpenRegister={openRegister} />

      {isAuthModalOpen && (
        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          onOpenRegister={() => {
            setIsAuthModalOpen(false);
            setIsRegisterModalOpen(true);
          }}
        />
      )}
      {isRegisterModalOpen && (
        <MerchantRegisterModal
          isOpen={isRegisterModalOpen}
          onClose={() => setIsRegisterModalOpen(false)}
          onOpenLogin={() => {
            setIsRegisterModalOpen(false);
            setIsAuthModalOpen(true);
          }}
        />
      )}
    </div>
  );
}
