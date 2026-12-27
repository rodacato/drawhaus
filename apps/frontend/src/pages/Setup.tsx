import { useState, useEffect } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { setupApi } from "@/api/setup";
import { SetupProgress } from "@/components/setup/SetupProgress";
import { SetupStep1 } from "@/components/setup/SetupStep1";
import { SetupStep2 } from "@/components/setup/SetupStep2";
import { SetupStep3 } from "@/components/setup/SetupStep3";
import { AuthShell } from "@/components/AuthShell";
import { ui } from "@/lib/ui";
import { getErrorMessage } from "@/lib/api-error";
import { BrandLogo } from "@/components/BrandLogo";

export function Setup() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [step, setStep] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [completeError, setCompleteError] = useState<string | null>(null);

  useEffect(() => {
    setupApi
      .getStatus()
      .then((status) => {
        if (status.setupCompleted) {
          navigate("/login", { replace: true });
        } else {
          setStep(typeof status.step === "number" ? status.step : 1);
          setLoading(false);
        }
      })
      .catch(() => {
        navigate("/login", { replace: true });
      });
  }, [navigate]);

  async function handleComplete() {
    setCompleteError(null);
    try {
      await setupApi.complete();
      navigate("/dashboard", { replace: true });
    } catch (err: unknown) {
      setCompleteError(getErrorMessage(err, "Could not finish setup"));
    }
  }

  async function handleStepComplete() {
    // Re-check status — setup may have been auto-completed (e.g. first user registration)
    try {
      const status = await setupApi.getStatus();
      if (status.setupCompleted) {
        navigate("/dashboard", { replace: true });
        return;
      }
      // The server tells step 2 from step 3 by the instance name, so a kept default name reads as 2.
      setStep(typeof status.step === "number" ? Math.max(status.step, step + 1) : step + 1);
    } catch {
      setStep(step + 1);
    }
  }

  if (loading || authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface">
        <div className="text-sm text-text-muted">Loading...</div>
      </div>
    );
  }

  // Past step 1 there are users, and only an admin who signs in can go on.
  if (step > 1 && !user) return <Navigate to="/login" replace />;

  return (
    <AuthShell narrow>
      <div className="space-y-4 text-center">
        <BrandLogo alt="Drawhaus" className="mx-auto h-10 w-10" />
        <h1 className={ui.h1}>Setup</h1>
        <SetupProgress current={step} />
      </div>

      {step === 1 && <SetupStep1 onComplete={handleStepComplete} />}
      {step === 2 && <SetupStep2 onComplete={handleStepComplete} />}
      {step === 3 && <SetupStep3 onComplete={handleComplete} />}
      {completeError && (
        <p role="alert" className={ui.alertError}>
          {completeError}
        </p>
      )}
    </AuthShell>
  );
}
