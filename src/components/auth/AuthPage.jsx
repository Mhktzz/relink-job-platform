import { useState } from "react";
import cashierPhoto from "../../assets/cashier.jpg";
import technicianPhoto from "../../assets/technician.jpg";
import Logo from "../common/Logo.jsx";
import Icon from "../common/Icon.jsx";
import { supabase } from "../../lib/supabaseClient.js";
import { appPath } from "../../lib/routes.js";
import "./AuthPage.css";

function AuthPage({ mode, role }) {
  const [message, setMessage] = useState(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      if (searchParams.get("idle_timeout") === "true") {
        return "Sesi Anda telah berakhir otomatis karena tidak ada aktivitas selama lebih dari 1 jam demi keamanan akun.";
      }
      return "";
    } catch {
      return "";
    }
  });
  const [messageType, setMessageType] = useState(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      return searchParams.get("idle_timeout") === "true" ? "error" : "info";
    } catch {
      return "info";
    }
  }); // 'info' | 'error' | 'success'
  const [isLoading, setIsLoading] = useState(false);

  // Form Fields State
  const [name, setName] = useState("");
  const [business, setBusiness] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordConfirm, setShowPasswordConfirm] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState("");

  // State Validasi Form Kosong & Animasi Getar
  const [errors, setErrors] = useState({});
  const [shakingFields, setShakingFields] = useState({});

  function handleFieldChange(fieldName, value, setter) {
    setter(value);
    if (errors[fieldName]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[fieldName];
        return next;
      });
    }
  }

  const isSignup = mode === "signup";
  const isResetMode = mode === "reset-password";
  const isWorker = role === "pekerja";
  const roleName = isWorker ? "Mitra Pekerja" : "Perusahaan / UMKM";
  const homeHref = appPath(isWorker ? "/pekerja" : "/");

  // Kriteria Validasi Kata Sandi Real-Time
  const passwordCriteria = {
    minLength: password.length >= 8,
    upperLower: /[a-z]/.test(password) && /[A-Z]/.test(password),
    number: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };

  const isPasswordCriteriaMet =
    passwordCriteria.minLength &&
    passwordCriteria.upperLower &&
    passwordCriteria.number &&
    passwordCriteria.symbol;

  // Status Pencocokan Kata Sandi Real-Time
  const isPasswordMatched = Boolean(password && passwordConfirm && password === passwordConfirm);
  const isPasswordMismatch = Boolean(password && passwordConfirm && password !== passwordConfirm);

  // Render Indikator Kriteria Kata Sandi
  const renderPasswordCriteria = () => (
    <div className="auth-password-criteria" aria-label="Ketentuan kata sandi">
      <div
        className={`auth-criteria-item ${
          passwordCriteria.minLength ? "is-met" : ""
        }`}
      >
        <span className="auth-criteria-circle">
          {passwordCriteria.minLength && <Icon name="check" size={9} />}
        </span>
        <span>Minimal 8 karakter</span>
      </div>

      <div
        className={`auth-criteria-item ${
          passwordCriteria.upperLower ? "is-met" : ""
        }`}
      >
        <span className="auth-criteria-circle">
          {passwordCriteria.upperLower && <Icon name="check" size={9} />}
        </span>
        <span>Huruf Besar &amp; Kecil</span>
      </div>

      <div
        className={`auth-criteria-item ${
          passwordCriteria.number ? "is-met" : ""
        }`}
      >
        <span className="auth-criteria-circle">
          {passwordCriteria.number && <Icon name="check" size={9} />}
        </span>
        <span>Angka</span>
      </div>

      <div
        className={`auth-criteria-item ${
          passwordCriteria.symbol ? "is-met" : ""
        }`}
      >
        <span className="auth-criteria-circle">
          {passwordCriteria.symbol && <Icon name="check" size={9} />}
        </span>
        <span>Simbol (@, #, !)</span>
      </div>
    </div>
  );

  // Handler Submit Login / Register
  async function handleSubmit(event) {
    event.preventDefault();
    setMessage("");

    // Validasi Form Kosong dengan Indikator & Animasi Getar
    const newErrors = {};
    const newShakes = {};

    if (isSignup) {
      if (!name.trim()) {
        newErrors.name = "Belum terisi";
        newShakes.name = true;
      }
      if (!isWorker && !business.trim()) {
        newErrors.business = "Belum terisi";
        newShakes.business = true;
      }
      if (!phone.trim()) {
        newErrors.phone = "Belum terisi";
        newShakes.phone = true;
      }
      if (!email.trim()) {
        newErrors.email = "Belum terisi";
        newShakes.email = true;
      }
      if (!password) {
        newErrors.password = "Belum terisi";
        newShakes.password = true;
      }
      if (!passwordConfirm) {
        newErrors.passwordConfirm = "Belum terisi";
        newShakes.passwordConfirm = true;
      }
    } else {
      if (!email.trim()) {
        newErrors.email = "Belum terisi";
        newShakes.email = true;
      }
      if (!password) {
        newErrors.password = "Belum terisi";
        newShakes.password = true;
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      setShakingFields(newShakes);
      setTimeout(() => {
        setShakingFields({});
      }, 500);
      return;
    }

    setIsLoading(true);

    try {
      if (isSignup) {
        // 1. Validasi Password
        if (!isPasswordCriteriaMet) {
          setMessage("Kata sandi harus memenuhi semua kriteria: minimal 8 karakter, huruf besar & kecil, angka, dan simbol (@, #, !).");
          setMessageType("error");
          setIsLoading(false);
          return;
        }

        if (password !== passwordConfirm) {
          setMessage("Konfirmasi kata sandi belum cocok.");
          setMessageType("error");
          setIsLoading(false);
          return;
        }

        // 2. Pendaftaran via Supabase Auth
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password: password,
          options: {
            data: {
              full_name: name.trim(),
              business_name: !isWorker ? business.trim() : null,
              phone: phone.trim(),
              role: isWorker ? "mitra" : "klien",
              onboarding_complete: false,
            },
          },
        });

        if (error) {
          const isAlreadyRegistered = String(error.message || "")
            .toLowerCase()
            .includes("already registered");
          setMessage(
            isAlreadyRegistered
              ? "Email ini sudah terdaftar. Gunakan email lain jika ingin mendaftar dengan peran berbeda."
              : `Gagal mendaftar: ${error.message}`
          );
          setMessageType("error");
          setIsLoading(false);
          return;
        }

        const userId = data.user?.id;
        if (userId && data.session) {
          // Simpan session info lokal untuk kemudahan akses
          localStorage.setItem(
            "relink_user",
            JSON.stringify({
              id: userId,
              email: email.trim(),
              full_name: name.trim(),
              phone: phone.trim(),
              business_name: !isWorker ? business.trim() : "Mitra Mandiri",
              role: isWorker ? "mitra" : "klien",
              is_demo: false,
              onboarding_complete: false,
            })
          );
          localStorage.setItem("relink_onboarding_pending", userId);
        }

        if (!data.session) {
          setMessageType("success");
          setMessage("Akun berhasil dibuat. Silakan cek email untuk mengonfirmasi akun sebelum masuk.");
          setIsLoading(false);
          return;
        }

        setMessageType("success");
        setMessage(
          isWorker
            ? "Akun Pekerja berhasil dibuat! Mengalihkan ke dashboard..."
            : "Akun UMKM berhasil dibuat! Mengalihkan ke dashboard..."
        );
        setTimeout(() => {
          window.location.href = appPath(isWorker ? "/pekerja" : "/dashboard");
        }, 1200);
      } else {
        // PROSES LOGIN
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password: password,
        });

        if (error) {
          setMessage("Email atau kata sandi yang Anda masukkan tidak sesuai.");
          setMessageType("error");
          setIsLoading(false);
          return;
        }

        // Ambil data profil dari database
        const userId = data.user?.id;
        const metaBusinessName = data.user?.user_metadata?.business_name || "";
        let businessName = isWorker
          ? "Mitra Mandiri"
          : metaBusinessName || "Usaha Saya";
        let fullName = data.user?.user_metadata?.full_name || "";
        const userRole = isWorker ? "mitra" : "klien";

        if (userId) {
          const { data: profile, error: profileError } = await supabase
            .from("profiles")
            .select("full_name, business_name, phone, role")
            .eq("id", userId)
            .maybeSingle();

          if (profileError) {
            console.error("[Relink Auth] Gagal memuat profil pengguna:", profileError);
            setMessage(`Login berhasil, tetapi profil belum dapat dimuat: ${profileError.message}`);
            setMessageType("error");
            setIsLoading(false);
            return;
          }

          const registeredRole = profile?.role || data.user?.user_metadata?.role || null;
          const isRegisteredWorker = registeredRole === "mitra" || registeredRole === "pekerja";
          const isRegisteredClient = registeredRole === "klien" || registeredRole === "umkm";

          if (isWorker && isRegisteredClient) {
            await supabase.auth.signOut().catch(() => {});
            setMessage(
              "Akun ini terdaftar sebagai Perusahaan / UMKM, bukan Mitra Pekerja. Silakan masuk melalui portal Perusahaan / UMKM atau daftar dengan email lain untuk akun Mitra Pekerja."
            );
            setMessageType("error");
            setIsLoading(false);
            return;
          }

          if (!isWorker && isRegisteredWorker) {
            await supabase.auth.signOut().catch(() => {});
            setMessage(
              "Akun ini terdaftar sebagai Mitra Pekerja, bukan Perusahaan / UMKM. Silakan masuk melalui portal Mitra Pekerja atau daftar dengan email lain untuk akun Perusahaan."
            );
            setMessageType("error");
            setIsLoading(false);
            return;
          }

          if (profile) {
            const profileBiz = profile.business_name;
            if (
              !isWorker &&
              metaBusinessName &&
              (!profileBiz || profileBiz === "Usaha Saya")
            ) {
              businessName = metaBusinessName;
              await supabase
                .from("profiles")
                .update({ business_name: metaBusinessName })
                .eq("id", userId);
            } else if (profileBiz) {
              businessName = profileBiz;
            }
            if (profile.full_name) fullName = profile.full_name;
          } else {
            const baseProfile = {
              id: userId,
              user_id: userId,
              full_name: fullName,
              business_name: isWorker ? null : businessName,
              phone: data.user?.user_metadata?.phone || null,
              role: userRole,
              tier: "Tier 1",
              trust_score: 0,
              is_verified: false,
            };
            let { error: insertProfileError } = await supabase.from("profiles").upsert({
              ...baseProfile,
              onboarding_complete: Boolean(data.user?.user_metadata?.onboarding_complete),
            });
            if (
              insertProfileError &&
              (insertProfileError.code === "42703" ||
                insertProfileError.code === "PGRST204" ||
                String(insertProfileError.message || "").includes("onboarding_complete"))
            ) {
              const fallbackRes = await supabase.from("profiles").upsert(baseProfile);
              insertProfileError = fallbackRes.error;
            }
            if (insertProfileError) {
              console.error("[Relink Auth] Gagal membuat profil pengguna:", insertProfileError);
              setMessage(`Login berhasil, tetapi profil belum dapat dibuat: ${insertProfileError.message}`);
              setMessageType("error");
              setIsLoading(false);
              return;
            }
          }

          localStorage.setItem(
            "relink_user",
            JSON.stringify({
              id: userId,
              email: data.user.email,
              full_name: fullName,
              phone: profile?.phone || data.user?.user_metadata?.phone || "",
              business_name: userRole === "mitra" ? "Mitra Mandiri" : businessName,
              role: userRole,
            })
          );
        }

        const isUserWorker = userRole === "mitra" || userRole === "pekerja";
        setMessageType("success");
        setMessage(
          isUserWorker
            ? "Login berhasil! Membuka dashboard Pekerja..."
            : "Login berhasil! Membuka dashboard UMKM..."
        );
        setTimeout(() => {
          window.location.href = appPath(isUserWorker ? "/pekerja" : "/dashboard");
        }, 800);
      }
    } catch (err) {
      console.error("[Relink Auth Error]", err);
      setMessage("Terjadi kendala koneksi ke server. Silakan coba kembali.");
      setMessageType("error");
    } finally {
      setIsLoading(false);
    }
  }

  // Handler Masuk Cepat Akun Demo UMKM (Toko Kue Bu Rina)
  function handleDemoLogin() {
    localStorage.setItem(
      "relink_user",
      JSON.stringify({
        id: "a1111111-1111-1111-1111-111111111111",
        email: "burina@tokokue.id",
        full_name: "Bu Rina",
        business_name: "Toko Kue Bu Rina",
        role: "klien",
        is_demo: true,
      })
    );
    setMessage("Masuk sebagai Toko Kue Bu Rina (Demo)...");
    setMessageType("success");
    setTimeout(() => {
      window.location.href = appPath("/dashboard");
    }, 600);
  }

  // Handler Masuk Cepat Akun Demo Pekerja (Dimas Prasetyo)
  function handleWorkerDemoLogin() {
    sessionStorage.setItem("relink_worker_menu", "beranda");
    localStorage.setItem(
      "relink_user",
      JSON.stringify({
        id: "w-1",
        email: "dimas.prasetyo@relink.id",
        full_name: "Dimas Prasetyo",
        business_name: "Mitra Mandiri",
        role: "mitra",
        tier: "Tier 1",
        trust_score: 98,
        is_demo: true,
      })
    );
    setMessage("Masuk sebagai Dimas Prasetyo (Demo Mitra Tier 1)...");
    setMessageType("success");
    setTimeout(() => {
      window.location.href = appPath("/pekerja");
    }, 600);
  }

  // Handler Kirim Tautan Lupa Kata Sandi
  async function handleForgotPasswordSubmit(e) {
    e.preventDefault();
    if (!resetEmail.trim()) {
      setErrors({ resetEmail: "Belum terisi" });
      setShakingFields({ resetEmail: true });
      setTimeout(() => setShakingFields({}), 500);
      return;
    }
    setIsLoading(true);
    setMessage("");

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        resetEmail.trim(),
        {
          redirectTo: `${window.location.origin}${appPath("/reset-password")}`,
        }
      );

      if (error) {
        setMessage(`Gagal mengirim pemulihan: ${error.message}`);
        setMessageType("error");
      } else {
        setMessage(
          `Tautan pemulihan kata sandi telah dikirim ke ${resetEmail.trim()}! Silakan periksa kotak masuk atau spam email Anda.`
        );
        setMessageType("success");
      }
    } catch (err) {
      console.error("[Forgot Password Error]", err);
      setMessage("Terjadi kendala koneksi ke server. Silakan coba kembali.");
      setMessageType("error");
    } finally {
      setIsLoading(false);
    }
  }

  // Handler Simpan Kata Sandi Baru (Reset Password)
  async function handleResetPasswordSubmit(e) {
    e.preventDefault();
    const newErrors = {};
    const newShakes = {};
    if (!password) {
      newErrors.password = "Belum terisi";
      newShakes.password = true;
    }
    if (!passwordConfirm) {
      newErrors.passwordConfirm = "Belum terisi";
      newShakes.passwordConfirm = true;
    }
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      setShakingFields(newShakes);
      setTimeout(() => setShakingFields({}), 500);
      return;
    }

    if (!isPasswordCriteriaMet) {
      setMessage("Kata sandi baru harus memenuhi semua kriteria: minimal 8 karakter, huruf besar & kecil, angka, dan simbol (@, #, !).");
      setMessageType("error");
      return;
    }
    if (password !== passwordConfirm) {
      setMessage("Konfirmasi kata sandi belum cocok.");
      setMessageType("error");
      return;
    }
    setIsLoading(true);
    setMessage("");

    try {
      const { error } = await supabase.auth.updateUser({
        password: password,
      });

      if (error) {
        setMessage(`Gagal menyetel kata sandi: ${error.message}`);
        setMessageType("error");
      } else {
        setMessage("Kata sandi baru berhasil disimpan! Mengalihkan ke halaman masuk...");
        setMessageType("success");
        setTimeout(() => {
          window.location.href = appPath(isWorker ? "/masuk?peran=pekerja" : "/masuk?peran=umkm");
        }, 1400);
      }
    } catch (err) {
      console.error("[Reset Password Error]", err);
      setMessage("Terjadi kendala saat memperbarui kata sandi.");
      setMessageType("error");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-frame">
        <section aria-labelledby="auth-title" className="auth-panel">
          <header className="auth-header">
            <Logo dark href={homeHref} />
            <a className="auth-back-link" href={homeHref}>
              &larr; Kembali ke Beranda
            </a>
          </header>

          <div className="auth-content">
            {isResetMode ? (
              <>
                <h1 id="auth-title">Buat Kata Sandi Baru</h1>
                <p className="auth-description">
                  Masukkan kata sandi baru untuk mengamankan akun bisnis Relink Anda.
                </p>

                <form className="auth-form" noValidate onSubmit={handleResetPasswordSubmit}>
                  <label className={`auth-field${errors.password ? " has-error" : ""}${shakingFields.password ? " is-shaking" : ""}`}>
                    <span>Kata Sandi Baru</span>
                    <div className="auth-password-input-wrap">
                      <input
                        autoComplete="new-password"
                        name="new-password"
                        onChange={(e) => handleFieldChange("password", e.target.value, setPassword)}
                        placeholder="Minimal 8 karakter"
                        type={showPassword ? "text" : "password"}
                        value={password}
                      />
                      <button
                        aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                        className="btn-toggle-password"
                        onClick={() => setShowPassword(!showPassword)}
                        tabIndex={-1}
                        type="button"
                      >
                        <Icon name={showPassword ? "eye-off" : "eye"} size={18} />
                      </button>
                    </div>
                    {errors.password && (
                      <span className="auth-field-error" role="alert">
                        <Icon name="alert" size={13} />
                        <span>Belum terisi</span>
                      </span>
                    )}
                    {renderPasswordCriteria()}
                  </label>

                  <label className={`auth-field${errors.passwordConfirm ? " has-error" : ""}${shakingFields.passwordConfirm ? " is-shaking" : ""}${isPasswordMatched ? " is-matched" : ""}`}>
                    <span>Konfirmasi Kata Sandi Baru</span>
                    <div className="auth-password-input-wrap">
                      <input
                        autoComplete="new-password"
                        name="confirm-new-password"
                        onChange={(e) => handleFieldChange("passwordConfirm", e.target.value, setPasswordConfirm)}
                        placeholder="Ulangi kata sandi baru"
                        type={showPasswordConfirm ? "text" : "password"}
                        value={passwordConfirm}
                      />
                      <button
                        aria-label={
                          showPasswordConfirm
                            ? "Sembunyikan konfirmasi kata sandi"
                            : "Tampilkan konfirmasi kata sandi"
                        }
                        className="btn-toggle-password"
                        onClick={() => setShowPasswordConfirm(!showPasswordConfirm)}
                        tabIndex={-1}
                        type="button"
                      >
                        <Icon
                          name={showPasswordConfirm ? "eye-off" : "eye"}
                          size={18}
                        />
                      </button>
                    </div>
                    {errors.passwordConfirm && (
                      <span className="auth-field-error" role="alert">
                        <Icon name="alert" size={13} />
                        <span>Belum terisi</span>
                      </span>
                    )}
                    {!errors.passwordConfirm && isPasswordMatched && (
                      <span className="auth-field-success" role="status">
                        <Icon name="check" size={13} />
                        <span>Password Sudah Sesuai</span>
                      </span>
                    )}
                    {!errors.passwordConfirm && isPasswordMismatch && (
                      <span className="auth-field-warning" role="status">
                        <Icon name="alert" size={13} />
                        <span>Kata sandi belum cocok</span>
                      </span>
                    )}
                  </label>

                  {message && (
                    <div
                      aria-live="polite"
                      className={`auth-message auth-message--${messageType}`}
                      role="status"
                    >
                      {message}
                    </div>
                  )}

                  <button
                    className="auth-submit"
                    disabled={isLoading}
                    type="submit"
                  >
                    {isLoading ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
                  </button>

                  <a
                    className="btn-auth-demo"
                    href={appPath(isWorker ? "/masuk?peran=pekerja" : "/masuk?peran=umkm")}
                    style={{
                      textAlign: "center",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      textDecoration: "none",
                    }}
                  >
                    &larr; Batalkan & Kembali ke Masuk
                  </a>
                </form>
              </>
            ) : isForgotPassword ? (
              <>
                <h1 id="auth-title">Atur Ulang Kata Sandi</h1>
                <p className="auth-description">
                  Masukkan email akun terdaftar Anda. Kami akan mengirimkan tautan pemulihan kata sandi ke kotak masuk Anda.
                </p>

                <form className="auth-form" noValidate onSubmit={handleForgotPasswordSubmit}>
                  <label className={`auth-field${errors.resetEmail ? " has-error" : ""}${shakingFields.resetEmail ? " is-shaking" : ""}`}>
                    <span>Email Akun Terdaftar</span>
                    <input
                      autoComplete="email"
                      name="reset-email"
                      onChange={(e) => handleFieldChange("resetEmail", e.target.value, setResetEmail)}
                      placeholder="nama@emailbisnis.com"
                      type="email"
                      value={resetEmail}
                    />
                    {errors.resetEmail && (
                      <span className="auth-field-error" role="alert">
                        <Icon name="alert" size={13} />
                        <span>Belum terisi</span>
                      </span>
                    )}
                  </label>

                  {message && (
                    <div
                      aria-live="polite"
                      className={`auth-message auth-message--${messageType}`}
                      role="status"
                    >
                      {message}
                    </div>
                  )}

                  <button
                    className="auth-submit"
                    disabled={isLoading}
                    type="submit"
                  >
                    {isLoading ? "Mengirim Tautan..." : "Kirim Tautan Pemulihan"}
                  </button>

                  <button
                    className="btn-auth-demo"
                    onClick={() => {
                      setIsForgotPassword(false);
                      setMessage("");
                    }}
                    type="button"
                  >
                    &larr; Kembali ke Halaman Masuk
                  </button>
                </form>
              </>
            ) : (
              <>
                <h1 id="auth-title">
                  {isSignup ? `Daftar Akun ${roleName}` : `Masuk ke ${roleName}`}
                </h1>
                <p className="auth-description">
                  {isSignup
                    ? isWorker
                      ? "Daftar akun Mitra Pekerja untuk mulai mencari peluang tugas lokal sesuai keahlian."
                      : "Buat akun Perusahaan / UMKM untuk mulai memposting tugas dan merekrut pekerja lokal tanpa repot."
                    : isWorker
                    ? "Masuk ke akun Mitra Pekerja Relink."
                    : "Masuk ke dashboard Perusahaan / UMKM dan kelola operasional tokomu."}
                </p>

                <nav aria-label="Pilih jenis akun" className="auth-role-switch">
                  <a
                    aria-current={!isWorker ? "page" : undefined}
                    className={
                      !isWorker
                        ? "auth-role-switch__link is-active"
                        : "auth-role-switch__link"
                    }
                    href={appPath(`/${isSignup ? "daftar" : "masuk"}?peran=umkm`)}
                  >
                    Perusahaan / UMKM
                  </a>
                  <a
                    aria-current={isWorker ? "page" : undefined}
                    className={
                      isWorker
                        ? "auth-role-switch__link is-active"
                        : "auth-role-switch__link"
                    }
                    href={appPath(`/${isSignup ? "daftar" : "masuk"}?peran=pekerja`)}
                  >
                    Mitra Pekerja
                  </a>
                </nav>

                <form className="auth-form" noValidate onSubmit={handleSubmit}>
                  {isSignup && (
                    <label className={`auth-field${errors.name ? " has-error" : ""}${shakingFields.name ? " is-shaking" : ""}`}>
                      <span>
                        {isWorker ? "Nama Lengkap" : "Nama Pemilik Usaha"}
                      </span>
                      <input
                        autoComplete="name"
                        name="name"
                        onChange={(e) => handleFieldChange("name", e.target.value, setName)}
                        placeholder={
                          isWorker ? "Nama sesuai KTP" : "Contoh: Ibu Rina Wati"
                        }
                        type="text"
                        value={name}
                      />
                      {errors.name && (
                        <span className="auth-field-error" role="alert">
                          <Icon name="alert" size={13} />
                          <span>Belum terisi</span>
                        </span>
                      )}
                    </label>
                  )}

                  {isSignup && !isWorker && (
                    <label className={`auth-field${errors.business ? " has-error" : ""}${shakingFields.business ? " is-shaking" : ""}`}>
                      <span>Nama Toko / Perusahaan</span>
                      <input
                        autoComplete="organization"
                        name="business"
                        onChange={(e) => handleFieldChange("business", e.target.value, setBusiness)}
                        placeholder="Contoh: Toko Kue Bu Rina"
                        type="text"
                        value={business}
                      />
                      {errors.business && (
                        <span className="auth-field-error" role="alert">
                          <Icon name="alert" size={13} />
                          <span>Belum terisi</span>
                        </span>
                      )}
                    </label>
                  )}

                  {isSignup && (
                    <label className={`auth-field${errors.phone ? " has-error" : ""}${shakingFields.phone ? " is-shaking" : ""}`}>
                      <span>Nomor WhatsApp / HP Aktif</span>
                      <input
                        autoComplete="tel"
                        name="phone"
                        onChange={(e) => handleFieldChange("phone", e.target.value, setPhone)}
                        placeholder="Contoh: 081234567890"
                        type="tel"
                        value={phone}
                      />
                      {errors.phone && (
                        <span className="auth-field-error" role="alert">
                          <Icon name="alert" size={13} />
                          <span>Belum terisi</span>
                        </span>
                      )}
                    </label>
                  )}

                  <label className={`auth-field${errors.email ? " has-error" : ""}${shakingFields.email ? " is-shaking" : ""}`}>
                    <span>Email Akun</span>
                    <input
                      autoComplete="email"
                      name="email"
                      onChange={(e) => handleFieldChange("email", e.target.value, setEmail)}
                      placeholder="nama@emailbisnis.com"
                      type="email"
                      value={email}
                    />
                    {errors.email && (
                      <span className="auth-field-error" role="alert">
                        <Icon name="alert" size={13} />
                        <span>Belum terisi</span>
                      </span>
                    )}
                  </label>

                  <label className={`auth-field${errors.password ? " has-error" : ""}${shakingFields.password ? " is-shaking" : ""}`}>
                    <div className="auth-field-header-row">
                      <span>Kata Sandi</span>
                      {!isSignup && (
                        <button
                          className="auth-forgot-link"
                          onClick={() => {
                            setIsForgotPassword(true);
                            setResetEmail(email);
                            setMessage("");
                            setErrors({});
                          }}
                          tabIndex={-1}
                          type="button"
                        >
                          Lupa kata sandi?
                        </button>
                      )}
                    </div>
                    <div className="auth-password-input-wrap">
                      <input
                        autoComplete={isSignup ? "new-password" : "current-password"}
                        minLength={isSignup ? 8 : 6}
                        name="password"
                        onChange={(e) => handleFieldChange("password", e.target.value, setPassword)}
                        placeholder={
                          isSignup ? "Minimal 8 karakter" : "Masukkan kata sandi"
                        }
                        type={showPassword ? "text" : "password"}
                        value={password}
                      />
                      <button
                        aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                        className="btn-toggle-password"
                        onClick={() => setShowPassword(!showPassword)}
                        tabIndex={-1}
                        type="button"
                      >
                        <Icon name={showPassword ? "eye-off" : "eye"} size={18} />
                      </button>
                    </div>
                    {errors.password && (
                      <span className="auth-field-error" role="alert">
                        <Icon name="alert" size={13} />
                        <span>Belum terisi</span>
                      </span>
                    )}
                    {isSignup && renderPasswordCriteria()}
                  </label>

                  {isSignup && (
                    <label className={`auth-field${errors.passwordConfirm ? " has-error" : ""}${shakingFields.passwordConfirm ? " is-shaking" : ""}${isPasswordMatched ? " is-matched" : ""}`}>
                      <span>Konfirmasi Kata Sandi</span>
                      <div className="auth-password-input-wrap">
                        <input
                          autoComplete="new-password"
                          minLength={6}
                          name="password-confirm"
                          onChange={(e) => handleFieldChange("passwordConfirm", e.target.value, setPasswordConfirm)}
                          placeholder="Ulangi kata sandi Anda"
                          type={showPasswordConfirm ? "text" : "password"}
                          value={passwordConfirm}
                        />
                        <button
                          aria-label={
                            showPasswordConfirm
                              ? "Sembunyikan konfirmasi kata sandi"
                              : "Tampilkan konfirmasi kata sandi"
                          }
                          className="btn-toggle-password"
                          onClick={() => setShowPasswordConfirm(!showPasswordConfirm)}
                          tabIndex={-1}
                          type="button"
                        >
                          <Icon
                            name={showPasswordConfirm ? "eye-off" : "eye"}
                            size={18}
                          />
                        </button>
                      </div>
                      {errors.passwordConfirm && (
                        <span className="auth-field-error" role="alert">
                          <Icon name="alert" size={13} />
                          <span>Belum terisi</span>
                        </span>
                      )}
                      {!errors.passwordConfirm && isPasswordMatched && (
                        <span className="auth-field-success" role="status">
                          <Icon name="check" size={13} />
                          <span>Password Sudah Sesuai</span>
                        </span>
                      )}
                      {!errors.passwordConfirm && isPasswordMismatch && (
                        <span className="auth-field-warning" role="status">
                          <Icon name="alert" size={13} />
                          <span>Kata sandi belum cocok</span>
                        </span>
                      )}
                    </label>
                  )}

                  {message && (
                    <div
                      aria-live="polite"
                      className={`auth-message auth-message--${messageType}`}
                      role="status"
                    >
                      {message}
                    </div>
                  )}

                  <button
                    className="auth-submit"
                    disabled={isLoading}
                    type="submit"
                  >
                    {isLoading ? (
                      "Memproses..."
                    ) : isSignup ? (
                      isWorker ? "Daftar Akun Mitra Pekerja" : "Daftar Akun UMKM"
                    ) : (
                      "Masuk ke Dashboard"
                    )}
                  </button>

                  {/* Tombol Akses Cepat Demo */}
                  <div className="auth-demo-divider">
                    <span>ATAU COBA LANGSUNG</span>
                  </div>
                  {isWorker ? (
                    <button
                      className="btn-auth-demo"
                      onClick={handleWorkerDemoLogin}
                      type="button"
                    >
                      Masuk Cepat Demo Mitra (Dimas Prasetyo) &rarr;
                    </button>
                  ) : (
                    <button
                      className="btn-auth-demo"
                      onClick={handleDemoLogin}
                      type="button"
                    >
                      Masuk Cepat Demo (Toko Kue Bu Rina) &rarr;
                    </button>
                  )}
                </form>

                <p className="auth-switch">
                  {isSignup ? "Sudah punya akun bisnis?" : "Belum mendaftarkan usaha Anda?"}{" "}
                  <a href={appPath(`/${isSignup ? "masuk" : "daftar"}?peran=${role}`)}>
                    {isSignup ? "Masuk sekarang" : "Daftar gratis di sini"}
                  </a>
                </p>
              </>
            )}
          </div>

          <p className="auth-legal">
            Dilindungi oleh Sistem Escrow & Garansi 100% Relink.
          </p>
        </section>

        <aside
          aria-label={`Tentang Relink untuk ${roleName}`}
          className="auth-art"
        >
          <img
            alt=""
            aria-hidden="true"
            className="auth-art__photo"
            src={isWorker ? technicianPhoto : cashierPhoto}
          />
          <div aria-hidden="true" className="auth-art__overlay" />
          <div
            aria-hidden="true"
            className="auth-art__orb auth-art__orb--one"
          />
          <div
            aria-hidden="true"
            className="auth-art__orb auth-art__orb--two"
          />
        </aside>
      </div>
    </main>
  );
}

export default AuthPage;
