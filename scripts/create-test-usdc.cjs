const fs = require("fs");
const path = require("path");
const os = require("os");

const {
    Keypair,
    PublicKey,
} = require("@solana/web3.js");

const {
    MintLayout,
    MINT_SIZE,
    TOKEN_PROGRAM_ID,
} = require("@solana/spl-token");

const USDC_MINT = new PublicKey(
    "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"
);

const walletPath = path.join(
    os.homedir(),
    ".config",
    "solana",
    "id.json"
);

const wallet = Keypair.fromSecretKey(
    Uint8Array.from(
        JSON.parse(fs.readFileSync(walletPath, "utf8"))
    )
);

const data = Buffer.alloc(MINT_SIZE);

MintLayout.encode(
    {
        mintAuthorityOption: 1,
        mintAuthority: wallet.publicKey,
        supply: 0n,
        decimals: 6,
        isInitialized: true,
        freezeAuthorityOption: 0,
        freezeAuthority: PublicKey.default,
    },
    data
);

const fixture = {
    pubkey: USDC_MINT.toBase58(),
    account: {
        lamports: 1461600,
        data: [
            data.toString("base64"),
            "base64",
        ],
        owner: TOKEN_PROGRAM_ID.toBase58(),
        executable: false,
        rentEpoch: 0,
        space: MINT_SIZE,
    },
};

const outputPath = path.join(
    __dirname,
    "..",
    "tests",
    "fixtures",
    "usdc-mint.json"
);

fs.mkdirSync(
    path.dirname(outputPath),
    { recursive: true }
);

fs.writeFileSync(
    outputPath,
    JSON.stringify(fixture, null, 2)
);

console.log("Local USDC fixture created");
console.log("Mint:", USDC_MINT.toBase58());
console.log("Authority:", wallet.publicKey.toBase58());
console.log("Decimals: 6");
console.log("Supply: 0");
console.log("File:", outputPath);