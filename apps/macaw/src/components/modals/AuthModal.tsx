"use client";

import { login, signup } from "@/data/services/auth.api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { TextMuted } from "@/components/ui/typography";
import { Eye, EyeOff, Info, Lock, Mail, User } from "lucide-react";
import { useState } from "react";
import { Field, FieldError, FieldLabel } from "../ui/field";
import { Alert, AlertTitle } from "../ui/alert";

type AuthMode = "login" | "signup";

interface AuthModalProps {
  initialMode?: AuthMode;
  trigger: React.ReactNode;
}

interface AuthFormProps {
  email: string;
  setEmail: (email: string) => void;
  password: string;
  setPassword: (password: string) => void;
  emailError?: string;
  passwordError?: string;
}

function LoginForm({
  email,
  setEmail,
  password,
  setPassword,
  emailError,
  passwordError,
}: AuthFormProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="grid gap-4">
      <Field data-invalid={!!emailError}>
        <FieldLabel htmlFor="email">Email</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>
              <Mail />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            required
            id="email"
            name="email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!emailError}
          />
        </InputGroup>
        {emailError && <FieldError>{emailError}</FieldError>}
      </Field>
      <Field data-invalid={!!passwordError}>
        <FieldLabel htmlFor="password">Password</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>
              <Lock />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            required
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!passwordError}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff /> : <Eye />}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        {passwordError && <FieldError>{passwordError}</FieldError>}
      </Field>
    </div>
  );
}

interface SignupFormProps extends AuthFormProps {
  firstName: string;
  setFirstName: (firstName: string) => void;
  lastName: string;
  setLastName: (lastName: string) => void;
  firstNameError?: string;
  lastNameError?: string;
}

function SignupForm({
  email,
  setEmail,
  password,
  setPassword,
  firstName,
  setFirstName,
  lastName,
  setLastName,
  emailError,
  passwordError,
  firstNameError,
  lastNameError,
}: SignupFormProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-4">
        <Field data-invalid={!!firstNameError}>
          <FieldLabel htmlFor="firstName">First Name</FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText>
                <User />
              </InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              required
              id="firstName"
              name="firstName"
              type="text"
              placeholder="John"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              aria-invalid={!!firstNameError}
            />
          </InputGroup>
          {firstNameError && <FieldError>{firstNameError}</FieldError>}
        </Field>
        <Field data-invalid={!!lastNameError}>
          <FieldLabel htmlFor="lastName">Last Name</FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText>
                <User />
              </InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              required
              id="lastName"
              name="lastName"
              type="text"
              placeholder="Doe"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              aria-invalid={!!lastNameError}
            />
          </InputGroup>
          {lastNameError && <FieldError>{lastNameError}</FieldError>}
        </Field>
      </div>
      <Field data-invalid={!!emailError}>
        <FieldLabel htmlFor="email">Email</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>
              <Mail />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            required
            id="email"
            name="email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!emailError}
          />
        </InputGroup>
        {emailError && <FieldError>{emailError}</FieldError>}
      </Field>
      <Field data-invalid={!!passwordError}>
        <FieldLabel htmlFor="password">Password</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>
              <Lock />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            required
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!passwordError}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff /> : <Eye />}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        {passwordError && <FieldError>{passwordError}</FieldError>}
      </Field>
    </div>
  );
}

const DEFAULT_DESTINATION = "/home";

/**
 * Where to go after authenticating: the page the user was bounced from
 * (`?redirectTo=`) when it is on this same origin, otherwise /home.
 */
function resolveDestination(): string {
  const raw = new URLSearchParams(window.location.search).get("redirectTo");
  if (!raw) return DEFAULT_DESTINATION;
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin || url.pathname === "/") {
      return DEFAULT_DESTINATION;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_DESTINATION;
  }
}

/**
 * Full page load instead of a client-side push, so the app boots with the
 * fresh auth cookie and no router cache from before the login.
 */
function goToApp() {
  window.location.assign(resolveDestination());
}

export function AuthModal({ initialMode = "login", trigger }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");

  // Error states
  const [emailError, setEmailError] = useState<string>();
  const [passwordError, setPasswordError] = useState<string>();
  const [firstNameError, setFirstNameError] = useState<string>();
  const [lastNameError, setLastNameError] = useState<string>();
  const [mainError, setMainError] = useState<string>();

  const handleLogin = async () => {
    const result = await login({ email, password });

    if (result.data) {
      goToApp();
      return;
    }

    if (result.errors && result.rawErrors?.fields) {
      setEmailError(result.rawErrors.fields.email?.[0]);
      setPasswordError(result.rawErrors.fields.password?.[0]);
    }
    if (result.errors && result.rawErrors?.details) {
      setMainError(result.rawErrors.details?.[0]);
    }
  };

  const handleSignup = async () => {
    const result = await signup({ firstName, lastName, email, password });

    if (result.data) {
      goToApp();
      return;
    }

    if (result.errors && result.rawErrors?.fields) {
      setFirstNameError(result.rawErrors.fields.firstName?.[0]);
      setLastNameError(result.rawErrors.fields.lastName?.[0]);
      setEmailError(result.rawErrors.fields.email?.[0]);
      setPasswordError(result.rawErrors.fields.password?.[0]);
    }
    if (result.errors && result.rawErrors?.details) {
      setMainError(result.rawErrors.details?.[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Clear previous errors
    setEmailError(undefined);
    setPasswordError(undefined);
    setFirstNameError(undefined);
    setLastNameError(undefined);

    if (mode === "login") {
      handleLogin();
    } else {
      handleSignup();
    }
  };

  const toggleMode = () => {
    setMode((prev) => (prev === "login" ? "signup" : "login"));
    // Clear errors when toggling mode
    setEmailError(undefined);
    setPasswordError(undefined);
    setFirstNameError(undefined);
    setLastNameError(undefined);
    setMainError(undefined);
  };

  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              {mode === "login" ? "Login" : "Create Account"}
            </DialogTitle>
            <DialogDescription>
              {mode === "login"
                ? "Enter your credentials to access your account"
                : "Sign up to get started with Calamo"}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            {mainError && (
              <Alert variant="destructive" className="mb-2">
                <Info />
                <AlertTitle>{mainError}</AlertTitle>
              </Alert>
            )}
            {mode === "login" ? (
              <LoginForm
                email={email}
                setEmail={setEmail}
                password={password}
                setPassword={setPassword}
                emailError={emailError}
                passwordError={passwordError}
              />
            ) : (
              <SignupForm
                email={email}
                setEmail={setEmail}
                password={password}
                setPassword={setPassword}
                firstName={firstName}
                setFirstName={setFirstName}
                lastName={lastName}
                setLastName={setLastName}
                emailError={emailError}
                passwordError={passwordError}
                firstNameError={firstNameError}
                lastNameError={lastNameError}
              />
            )}
          </div>
          <div className="flex flex-col gap-4">
            <Button type="submit" className="w-full">
              {mode === "login" ? "Login" : "Sign Up"}
            </Button>
            <button type="button" onClick={toggleMode} className="text-center">
              <TextMuted className="hover:text-primary transition-colors underline cursor-pointer">
                {mode === "login"
                  ? "Don't have an account? Sign up"
                  : "Already have an account? Login"}
              </TextMuted>
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
