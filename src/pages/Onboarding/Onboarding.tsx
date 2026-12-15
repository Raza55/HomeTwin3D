// Modified for HomeTwin3D: project repository link. See ORIGIN.md.
import { useState, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sun, Moon, Github } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { useDemoMode } from '../../contexts/DemoModeContext';
import { useSimulationMode } from '../../contexts/SimulationModeContext';
import { useTranslation } from '../../contexts/LanguageContext';
import { getConfig, updateConfig, importBackup, getModelBlob } from '../../services/configApi';
import { getSettings, getSetting } from '../../services/settingsStore';
import { joinedSharedInstallation } from '../../services/sharedStore';
import WelcomeStep from './steps/WelcomeStep';
import ImportReportStep from './steps/ImportReportStep';
import HASetupStep, { testHA } from './steps/HASetupStep';
import ModelUploadStep from './steps/ModelUploadStep';
import LocationStep from './steps/LocationStep';
import CompletionStep from './steps/CompletionStep';
import './Onboarding.css';

// Steps: Welcome(0) ImportReport(1) HA(2) Model(3) Location(4) Done(5)
const STEP_LABELS = ['Welcome', 'Import', 'Home Assistant', '3D Model', 'Location', 'Done'];

interface ImportReport {
  hasModel: boolean;
  modelSize?: string;
  hasSettings: boolean;
  haStatus: 'success' | 'error' | 'missing';
  haError?: string;
  haUrl?: string;
  haPort?: number;
  lightsCount: number;
  displaysCount: number;
  wallsCount: number;
  tubesCount: number;
  settingsCount: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const DEFAULT_SETTINGS_VALUES: Record<string, Record<string, unknown>> = {
  connection: { mode: 'live' },
  appearance: { theme: 'dark' },
  render: { edgeMode: 'enhanced', edgeWidth: 3, groundGrid: false, perspective: true },
  environment: { sunLiveMode: true, weatherEnabled: true },
};

function countCustomSettings(): number {
  const settings = getSettings();
  let count = 0;
  for (const [section, defaults] of Object.entries(DEFAULT_SETTINGS_VALUES)) {
    const sectionData = settings[section as keyof typeof settings] as unknown as Record<string, unknown>;
    for (const [key, defaultVal] of Object.entries(defaults)) {
      if (JSON.stringify(sectionData[key]) !== JSON.stringify(defaultVal)) count++;
    }
  }
  // Camera controls: check if any differ from all-true defaults
  const cam = settings.controls.cameraControls;
  const allTrue = (f: { zoom: boolean; rotate: boolean; pan: boolean }) => f.zoom && f.rotate && f.pan;
  if (!allTrue(cam.desktop) || !allTrue(cam.mobile)) count++;
  return count;
}

export default function Onboarding() {
  const { theme, resolved, setTheme } = useTheme();
  const { setDemoMode } = useDemoMode();
  const { setSimulationMode } = useSimulationMode();
  const t = useTranslation();
  const navigate = useNavigate();

  // A browser that received the shared installation only needs its own HA
  // connection: it starts right at that step.
  const [sharedJoined] = useState(joinedSharedInstallation);
  const [currentStep, setCurrentStep] = useState(sharedJoined ? 2 : 0);
  const [isImportMode, setIsImportMode] = useState(sharedJoined);
  const [hasModel, setHasModel] = useState(false);
  const [hasLocation, setHasLocation] = useState(false);
  const [importedHA, setImportedHA] = useState<{ url: string; port: number; token: string; error?: string } | null>(null);
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  // A browser bounced back here (model missing) keeps its stored connection.
  const [storedHA] = useState(() => {
    const ha = getSetting('connection').haSettings;
    return ha.url && ha.token ? { url: ha.url, port: ha.port, token: ha.token } : undefined;
  });
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const firstStepRef = useRef(true);

  const goTo = useCallback((step: number) => {
    setCurrentStep(step);
  }, []);

  // Connection already stored but no model: continue at the model step instead of
  // asking for the token again. Shared installations keep their HA step.
  useEffect(() => {
    if (sharedJoined || !storedHA) return;
    let cancelled = false;
    getModelBlob().then(blob => {
      if (!cancelled && !blob) setCurrentStep(step => step === 0 ? 3 : step);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [sharedJoined, storedHA]);

  // Move keyboard and screen reader focus to the step that slid in.
  useEffect(() => {
    if (firstStepRef.current) { firstStepRef.current = false; return; }
    const frame = requestAnimationFrame(() => slideRefs.current[currentStep]?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [currentStep]);

  const handleConnect = useCallback(() => {
    setDemoMode(false);
    goTo(2); // HA setup
  }, [goTo, setDemoMode]);

  const handleSimulation = useCallback(() => {
    setSimulationMode(true);
    navigate('/');
  }, [setSimulationMode, navigate]);

  const handleHAComplete = useCallback(() => {
    if (isImportMode) {
      // Import already loaded config + model, just finish
      updateConfig({ onboarding: { completed: true } });
      window.location.href = import.meta.env.BASE_URL;
      return;
    }
    goTo(3); // Model upload
  }, [goTo, isImportMode]);

  const handleModelComplete = useCallback(() => {
    setHasModel(true);
    goTo(4); // Location
  }, [goTo]);

  const handleLocationComplete = useCallback(() => {
    setHasLocation(true);
    goTo(5); // Completion
  }, [goTo]);

  const handleImport = useCallback(async (file: File) => {
    try {
      const result = await importBackup(file);
      setIsImportMode(true);

      // Test HA settings from the imported backup
      const ha = getSetting('connection').haSettings;
      let haStatus: ImportReport['haStatus'] = 'missing';
      let haError: string | undefined;

      if (ha.url && ha.token) {
        const test = await testHA(ha.url, ha.port, ha.token);
        if (test.success) {
          haStatus = 'success';
        } else {
          haStatus = 'error';
          haError = test.error || t('onboarding.connectionFailed');
          setImportedHA({ ...ha, error: haError });
        }
      } else {
        setImportedHA(ha.url ? { ...ha } : null);
      }

      // Gather stats from imported config
      const config = getConfig();
      let modelSize: string | undefined;
      if (result.hasModel) {
        const blob = await getModelBlob();
        if (blob) modelSize = formatBytes(blob.size);
      }

      setImportReport({
        hasModel: result.hasModel,
        modelSize,
        hasSettings: result.hasSettings,
        haStatus,
        haError,
        haUrl: ha.url || undefined,
        haPort: ha.url ? ha.port : undefined,
        lightsCount: config.lights?.length ?? 0,
        displaysCount: config.displays?.length ?? 0,
        wallsCount: config.shadowWalls?.length ?? 0,
        tubesCount: config.tubes?.length ?? 0,
        settingsCount: result.hasSettings ? countCustomSettings() : 0,
      });

      goTo(1); // Import Report
    } catch (err) {
      // The welcome step shows the failure next to the import button.
      throw err;
    }
  }, [goTo, t]);

  const handleImportReportContinue = useCallback(() => {
    if (importReport?.haStatus === 'success') {
      // HA works — go straight to dashboard
      updateConfig({ onboarding: { completed: true } });
      window.location.href = import.meta.env.BASE_URL;
    } else {
      // HA failed or missing — go to HA setup
      goTo(2);
    }
  }, [goTo, importReport]);

  const handleEnterDashboard = useCallback(async () => {
    try {
      await updateConfig({ onboarding: { completed: true } });
    } catch {
      // Continue anyway — worst case user sees onboarding again
    }
    localStorage.setItem('showTour', 'true');
    // Full reload so AppRoutes re-fetches config with onboarding.completed = true
    window.location.href = import.meta.env.BASE_URL;
  }, []);

  const slideClass = (index: number) => {
    if (index === currentStep) return 'onboarding-slide active';
    if (index < currentStep) return 'onboarding-slide left';
    return 'onboarding-slide right';
  };

  // Off screen slides stay mounted for the slide animation, but must not take
  // focus or be read out (inert: same pattern as the mobile start page).
  const renderSlide = (index: number, children: ReactNode) => (
    <div
      className={slideClass(index)}
      ref={el => { slideRefs.current[index] = el; }}
      tabIndex={-1}
      aria-hidden={index !== currentStep}
      {...{ inert: index !== currentStep ? '' : undefined }}
    >
      {children}
    </div>
  );

  // Steps where Back/Skip should not appear
  const isReportStep = currentStep === 1;
  const showNav = currentStep > 0 && currentStep < STEP_LABELS.length - 1 && !isReportStep;

  // Compute visible steps for the current path
  // Connect: Welcome → HA → Model → Location → Done
  // Import:  Welcome → Report → (HA →) Dashboard  (HA only if connection failed)
  // Simulation: goes directly to dashboard (not through these steps)
  // Shared installation (no backup report): Welcome → HA → Dashboard
  const pathSteps: number[] = isImportMode && !importReport
    ? [0, 2]
    : isImportMode
    ? importReport?.haStatus === 'success'
      ? [0, 1]           // report then dashboard
      : [0, 1, 2]        // report then HA then dashboard
    : [0, 2, 3, 4, 5];   // full path

  const dotIndex = pathSteps.indexOf(currentStep);
  const dotCount = pathSteps.length;

  return (
    <div className="onboarding">
      <button
        className="onboarding-theme-toggle"
        onClick={() => setTheme(resolved === 'dark' ? 'light' : 'dark')}
        title={t('settings.switchTheme', { theme: resolved === 'dark' ? t('settings.light') : t('settings.dark') })}
      >
        {resolved === 'dark'
          ? <Sun key="sun" size={28} strokeWidth={1.5} />
          : <Moon key="moon" size={28} strokeWidth={1.5} />}
      </button>

      <div className="onboarding-steps">
        {renderSlide(0,
          <WelcomeStep onConnect={handleConnect} onSimulation={handleSimulation} onImport={handleImport} />
        )}

        {renderSlide(1,
          importReport && (
            <ImportReportStep
              hasModel={importReport.hasModel}
              modelSize={importReport.modelSize}
              hasSettings={importReport.hasSettings}
              haStatus={importReport.haStatus}
              haError={importReport.haError}
              haUrl={importReport.haUrl}
              haPort={importReport.haPort}
              lightsCount={importReport.lightsCount}
              displaysCount={importReport.displaysCount}
              wallsCount={importReport.wallsCount}
              tubesCount={importReport.tubesCount}
              settingsCount={importReport.settingsCount}
              onContinue={handleImportReportContinue}
            />
          )
        )}

        {renderSlide(2,
          /* Remount after an import so the form picks up the restored URL/port. */
          <HASetupStep
            key={importedHA ? `${importedHA.url}:${importedHA.port}` : 'empty'}
            onComplete={handleHAComplete}
            initialHA={importedHA ?? storedHA}
            notice={sharedJoined && !importReport ? t('onboarding.sharedJoinedNotice') : undefined}
          />
        )}

        {renderSlide(3, <ModelUploadStep onComplete={handleModelComplete} />)}

        {renderSlide(4, <LocationStep onComplete={handleLocationComplete} />)}

        {renderSlide(5,
          <CompletionStep
            demoMode={false}
            hasModel={hasModel}
            hasLocation={hasLocation}
            onEnter={handleEnterDashboard}
          />
        )}
      </div>

      <div className="onboarding-nav">
        <div className="onboarding-nav-group">
          {showNav && dotIndex > 0 && (
            <button
              className="onboarding-btn"
              onClick={() => goTo(pathSteps[dotIndex - 1])}
            >
              {t('onboarding.back')}
            </button>
          )}
        </div>

        {currentStep > 0 && (
          <div className="onboarding-dots">
            {Array.from({ length: dotCount }, (_, i) => (
              <div
                key={i}
                className={`onboarding-dot${i === dotIndex ? ' active' : ''}${i < dotIndex ? ' done' : ''}`}
              />
            ))}
          </div>
        )}

        <div className="onboarding-nav-group" />
      </div>

      <a
        className="onboarding-github-link"
        href="https://github.com/Raza55/HomeTwin3D"
        target="_blank"
        rel="noopener noreferrer"
        title={t('onboarding.githubTitle')}
      >
        <Github size={28} strokeWidth={1.5} />
      </a>
    </div>
  );
}
