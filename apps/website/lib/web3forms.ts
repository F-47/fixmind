const SUBMIT_URL = "https://api.web3forms.com/submit";

export async function submitWeb3Form(form: HTMLFormElement): Promise<void> {
  const response = await fetch(SUBMIT_URL, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: new FormData(form),
  });
  const result = (await response.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
  };
  if (!response.ok || !result.success) {
    throw new Error(result.message || "The form couldn't be sent. Please try again.");
  }
}
