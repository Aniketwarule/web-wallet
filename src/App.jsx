import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, Copy, Eye, EyeOff, MoonStar, Sun, Trash2, Wallet } from 'lucide-react';
import { Button } from './components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { Textarea } from './components/ui/textarea';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './components/ui/accordion';
import { cn } from './lib/utils';
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from 'bip39';
import { HDNodeWallet } from 'ethers';
import { HDKey } from 'micro-ed25519-hdkey';
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';

const WALLET_CHOICES = [
  { id: 'ethereum', label: 'Ethereum Wallet', ticker: 'ETH' },
  { id: 'solana', label: 'Solana Wallet', ticker: 'SOL' }
];

const DEFAULT_SEED_WORDS = Array.from({ length: 12 }, (_, i) => `word${i + 1}`);
const WALLET_STORAGE_KEY = 'ani-wallet-state-v1';

function deriveEthereumWallet(mnemonic, index) {
  const path = `m/44'/60'/0'/0/${index}`;
  const wallet = HDNodeWallet.fromPhrase(mnemonic, undefined, path);

  return {
    id: String(index + 1),
    publicId: wallet.address,
    privateId: wallet.privateKey,
    nativeBalance: '0.00',
    usdcBalance: '0.00'
  };
}

function deriveSolanaWallet(mnemonic, index) {
  const seed = mnemonicToSeedSync(mnemonic);
  const hd = HDKey.fromMasterSeed(seed);
  const child = hd.derive(`m/44'/501'/${index}'/0'`);

  if (!child.privateKey) {
    throw new Error('Unable to derive Solana private key');
  }

  const keypair = Keypair.fromSeed(child.privateKey);

  return {
    id: String(index + 1),
    publicId: keypair.publicKey.toBase58(),
    privateId: bs58.encode(keypair.secretKey),
    nativeBalance: '0.00',
    usdcBalance: '0.00'
  };
}

function deriveWalletByChain(chain, mnemonic, index) {
  return chain === 'solana' ? deriveSolanaWallet(mnemonic, index) : deriveEthereumWallet(mnemonic, index);
}

function App() {
  const [activeMnemonic, setActiveMnemonic] = useState('');
  const [theme, setTheme] = useState('dark');
  const [step, setStep] = useState('choose');
  const [selectedChain, setSelectedChain] = useState('');
  const [seedInput, setSeedInput] = useState('');
  const [seedWords, setSeedWords] = useState(DEFAULT_SEED_WORDS);
  const [wallets, setWallets] = useState([]);
  const [copyFeedback, setCopyFeedback] = useState('Click Copy to copy seed phrase');
  const [visiblePrivateKeys, setVisiblePrivateKeys] = useState({});
  const [toasts, setToasts] = useState([]);
  const [isStorageReady, setIsStorageReady] = useState(false);

  const selectedChainInfo = useMemo(
    () => WALLET_CHOICES.find((choice) => choice.id === selectedChain) || null,
    [selectedChain]
  );

  const selectedChainLabel = selectedChainInfo?.label || 'Ani-wallet';
  const ticker = selectedChainInfo?.ticker || 'ETH';

  useEffect(() => {
    try {
      const savedState = localStorage.getItem(WALLET_STORAGE_KEY);

      if (!savedState) {
        return;
      }

      const parsed = JSON.parse(savedState);
      if (!parsed || typeof parsed !== 'object') {
        return;
      }

      if (parsed.theme === 'light' || parsed.theme === 'dark') {
        setTheme(parsed.theme);
      }

      if (parsed.selectedChain === 'ethereum' || parsed.selectedChain === 'solana') {
        setSelectedChain(parsed.selectedChain);
      }

      if (Array.isArray(parsed.seedWords) && parsed.seedWords.length > 0) {
        setSeedWords(parsed.seedWords.slice(0, 12));
      }

      if (typeof parsed.activeMnemonic === 'string') {
        setActiveMnemonic(parsed.activeMnemonic);
      }

      if (Array.isArray(parsed.wallets)) {
        setWallets(parsed.wallets);
        if (parsed.wallets.length > 0) {
          setStep('wallet');
        }
      }

      if (parsed.visiblePrivateKeys && typeof parsed.visiblePrivateKeys === 'object') {
        setVisiblePrivateKeys(parsed.visiblePrivateKeys);
      }
    } catch {
      // Ignore malformed localStorage state and continue with defaults.
    } finally {
      setIsStorageReady(true);
    }
  }, []);

  useEffect(() => {
    if (!isStorageReady) {
      return;
    }

    if (!wallets.length && !activeMnemonic && !selectedChain) {
      localStorage.removeItem(WALLET_STORAGE_KEY);
      return;
    }

    const stateToPersist = {
      theme,
      selectedChain,
      seedWords,
      activeMnemonic,
      wallets,
      visiblePrivateKeys
    };

    localStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(stateToPersist));
  }, [
    theme,
    selectedChain,
    seedWords,
    activeMnemonic,
    wallets,
    visiblePrivateKeys,
    isStorageReady
  ]);

  const addToast = (type, message) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 2600);
  };

  const submitSeedStep = () => {
    const cleaned = seedInput.trim();
    const mnemonic = cleaned || generateMnemonic();

    if(!validateMnemonic(mnemonic)) {
     setCopyFeedback('Invalid seed phrase. Please check and try again.');
     return;
    }

    const words = mnemonic.split(/\s+/).slice(0, 12);
    setSeedWords(words);
    setActiveMnemonic(words.join(' '));

     const firstWallet = deriveWalletByChain(selectedChain, words.join(' '), 0);
    setWallets([firstWallet]);
    setStep('wallet');
  };

  const handleGenerateWallet = () => {
     if (!activeMnemonic) return;
     const nextIndex = wallets.length;
     const nextWallet = deriveWalletByChain(selectedChain, activeMnemonic, nextIndex);
     setWallets((prev) => [...prev, nextWallet]);
  };

  const handleDeleteWallet = (id) => {
    const confirmed = window.confirm('Delete this wallet? This action cannot be undone.');
    if (!confirmed) {
      addToast('warning', 'Delete cancelled');
      return;
    }

    setWallets((prev) => prev.filter((wallet) => wallet.id !== id));
    addToast('success', 'Wallet deleted');
  };

  const handleClearWallets = () => {
    const confirmed = window.confirm('Clear all wallets and reset to the first screen?');
    if (!confirmed) {
      addToast('warning', 'Clear wallet cancelled');
      return;
    }

    setWallets([]);
    setSelectedChain('');
    setSeedInput('');
    setSeedWords(DEFAULT_SEED_WORDS);
    setCopyFeedback('Click Copy to copy seed phrase');
    setVisiblePrivateKeys({});
    setStep('choose');
    setActiveMnemonic('');
    localStorage.removeItem(WALLET_STORAGE_KEY);
    addToast('success', 'All wallets cleared');
  };

  const togglePrivateKeyVisibility = (walletId) => {
    setVisiblePrivateKeys((prev) => ({
      ...prev,
      [walletId]: !prev[walletId]
    }));
  };

  const copySeed = async () => {
    try {
      await navigator.clipboard.writeText(activeMnemonic || seedWords.join(' '));
      setCopyFeedback('Copied seed phrase');
    } catch {
      setCopyFeedback('Copy unavailable in this browser');
    }
  };

  return (
    <div className={theme === 'dark' ? 'dark' : ''}>
      <div className="min-h-screen bg-zinc-100 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-10">
          <div className="pointer-events-none fixed right-4 top-4 z-50 flex w-[300px] flex-col gap-2">
            {toasts.map((toast) => (
              <div
                key={toast.id}
                className={cn(
                  'rounded-lg border px-3 py-2 text-sm shadow-md',
                  toast.type === 'success' &&
                    'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
                  toast.type === 'warning' &&
                    'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'
                )}
              >
                {toast.message}
              </div>
            ))}
          </div>

          <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight">Ani-wallet</h1>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Simple web wallet</p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="gap-2"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <MoonStar className="h-4 w-4" />}
              {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            </Button>
          </header>

          {step === 'choose' && (
            <Card className="border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              <CardHeader>
                <CardTitle>Choose Wallet Type</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid gap-4 md:grid-cols-2">
                  {WALLET_CHOICES.map((chain) => (
                    <button
                      key={chain.id}
                      type="button"
                      onClick={() => {
                        setSelectedChain(chain.id);
                        setStep('seed');
                      }}
                      className={cn(
                        'group rounded-xl border border-zinc-200 bg-zinc-50 p-5 text-left',
                        'hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-700 dark:hover:bg-zinc-900'
                      )}
                    >
                      <div className="mb-5 inline-flex rounded-lg border border-zinc-200 p-2 dark:border-zinc-800">
                        <Wallet className="h-5 w-5 text-zinc-700 dark:text-zinc-300" />
                      </div>
                      <p className="text-xl font-bold">{chain.label}</p>
                      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                        Continue with {chain.ticker} wallet.
                      </p>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {step === 'seed' && (
            <Card className="border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              <CardHeader>
                <CardTitle>{selectedChainLabel}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <Textarea
                  rows={5}
                  placeholder="Paste your seed phrase (leave blank to generate new one)"
                  value={seedInput}
                  onChange={(event) => setSeedInput(event.target.value)}
                />

                <div className="flex flex-wrap gap-3">
                  <Button type="button" variant="primary" onClick={submitSeedStep}>
                    {seedInput.trim() ? 'Add wallet' : 'Generate Wallet'}
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => setStep('choose')} className="gap-2">
                    <ChevronLeft className="h-4 w-4" />
                    Back
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {step === 'wallet' && (
            <div className="space-y-4">
              <Card className="border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                <CardHeader className="pb-4">
                  <div className="flex items-center justify-between gap-3">
                    <CardTitle>{selectedChainLabel}</CardTitle>
                    <Button type="button" variant="destructive" size="sm" onClick={handleClearWallets}>
                      Clear Wallet
                    </Button>
                  </div>
                </CardHeader>

                <CardContent>
                  <Accordion type="single" collapsible defaultValue="seed-phrase" className="w-full">
                    <AccordionItem value="seed-phrase" className="border border-zinc-200 px-4 dark:border-zinc-800">
                      <AccordionTrigger>Your Secret Phrase</AccordionTrigger>
                      <AccordionContent>
                        <div className="space-y-4 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {Array.from({ length: 12 }, (_, idx) => (
                              <div
                                key={idx}
                                className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-base dark:border-zinc-800 dark:bg-zinc-900"
                              >
                                {seedWords[idx] || '-'}
                              </div>
                            ))}
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <Button type="button" variant="outline" size="sm" className="gap-2" onClick={copySeed}>
                              <Copy className="h-4 w-4" />
                              Copy
                            </Button>
                            <p className="text-sm text-zinc-600 dark:text-zinc-400">{copyFeedback}</p>
                          </div>
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </CardContent>
              </Card>

              <Card className="border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                <CardHeader className="pb-1">
                  <CardTitle></CardTitle>
                </CardHeader>

                <CardContent className="space-y-4">
                  {wallets.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                      No wallets yet.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {wallets.map((wallet, idx) => {
                        const isVisible = !!visiblePrivateKeys[wallet.id];
                        return (
                          <div
                            key={wallet.id}
                            className="rounded-2xl border border-zinc-200 bg-zinc-100/60 p-4 dark:border-zinc-800 dark:bg-zinc-950/60"
                          >
                            <div className="mb-4 flex items-center justify-between gap-3">
                              <h4 className="text-2xl font-bold tracking-tight">Wallet {idx + 1}</h4>
                              <button
                                type="button"
                                aria-label="Delete wallet"
                                onClick={() => handleDeleteWallet(wallet.id)}
                                className="rounded-md p-2 text-red-500 hover:bg-red-100 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="h-5 w-5" />
                              </button>
                            </div>

                            <div className="rounded-xl border border-zinc-200 bg-zinc-200/40 p-4 dark:border-zinc-800 dark:bg-zinc-900/70">
                              <div className="mb-5 space-y-2">
                                <p className="text-xl font-semibold tracking-tight">Public Key</p>
                                <p className="break-all text-md text-zinc-700 dark:text-zinc-300">{wallet.publicId}</p>
                              </div>

                              <div className="mb-4 space-y-2">
                                <p className="text-xl font-semibold tracking-tight">Private Key</p>
                                <div className="flex items-center gap-3">
                                  <p className="flex-1 break-all text-md text-zinc-700 dark:text-zinc-300">
                                    {isVisible ? wallet.privateId : '•'.repeat(80)}
                                  </p>
                                  <button
                                    type="button"
                                    aria-label={isVisible ? 'Hide private key' : 'Unhide private key'}
                                    onClick={() => togglePrivateKeyVisibility(wallet.id)}
                                    className="rounded-md p-2 text-zinc-600 hover:bg-zinc-200 dark:text-zinc-300 dark:hover:bg-zinc-800"
                                  >
                                    {isVisible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                                  </button>
                                </div>
                              </div>

                              <div className="flex flex-wrap gap-2">
                                <span className="rounded-full border border-zinc-300 px-3 py-1 text-sm font-semibold dark:border-zinc-700">
                                  {ticker}: {wallet.nativeBalance}
                                </span>
                                <span className="rounded-full border border-zinc-300 px-3 py-1 text-sm font-semibold dark:border-zinc-700">
                                  USDC: {wallet.usdcBalance}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <Button type="button" variant="primary" onClick={handleGenerateWallet}>
                      Generate Wallet
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;
