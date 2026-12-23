import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { CoshareWeb3 } from "../target/types/coshare_web3";
import { expect } from "chai";
import { PublicKey, Keypair, Transaction, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, getAccount, getMint, mintTo, closeAccount, transfer, createTransferInstruction } from "@solana/spl-token";

describe("USDC payments", () => {
  const envProvider = anchor.AnchorProvider.env();
  const provider = new anchor.AnchorProvider(
  envProvider.connection,
    envProvider.wallet,
    {
        commitment: "confirmed",
        preflightCommitment: "confirmed",
        skipPreflight: false,
    }
    );

    anchor.setProvider(provider);

  const program = anchor.workspace
    .CoshareWeb3 as Program<CoshareWeb3>;

  const connection = provider.connection;
  const payer = (provider.wallet as anchor.Wallet).payer;

  const USDC_MINT = new PublicKey(
    "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"
  );

  const treasury = new PublicKey("CQCZKy1Z8NaY7xAkZuB9zh8QAwWjZW2qU58FyRRLNRTD");
  function feePda(group: PublicKey) {
    return PublicKey.findProgramAddressSync([Buffer.from("fee"), group.toBuffer()], program.programId)[0];
  }
  const PRICE = 5_000_000;
  const INITIAL_BALANCE = 100_000_000;

  const organizer = Keypair.generate();
  const user1 = Keypair.generate();
  const user2 = Keypair.generate();
  const outsider = Keypair.generate();

  let nextGroupId = Date.now();

  type TestGroup = {
    id: BN;
    group: PublicKey;
    vault: PublicKey;
    deadline: number;
    activationDeadline: number;
  };

  function ata(wallet: PublicKey): PublicKey {
    return getAssociatedTokenAddressSync(
      USDC_MINT,
      wallet
    );
  }

  function memberPda(
    group: PublicKey,
    wallet: PublicKey
  ): PublicKey {
    return PublicKey.findProgramAddressSync(
      [
        Buffer.from("usdc_member"),
        group.toBuffer(),
        wallet.toBuffer(),
      ],
      program.programId
    )[0];
  }

  async function chainTime(): Promise<number> {
    const slot = await connection.getSlot("confirmed");
    const time = await connection.getBlockTime(slot);

    if (time === null) {
      throw new Error("Unable to read blockchain time");
    }

    return time;
  }

  async function waitUntil(timestamp: number) {
    while ((await chainTime()) < timestamp) {
      await new Promise((resolve) =>
        setTimeout(resolve, 500)
      );
    }
  }

  async function fundWallet(wallet: Keypair) {
    const transaction = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: payer.publicKey,
        toPubkey: wallet.publicKey,
        lamports: 2 * LAMPORTS_PER_SOL,
      })
    );

    await provider.sendAndConfirm(transaction);
  }

  async function createAta(wallet: PublicKey) {
    const address = ata(wallet);

    console.log("Creating ATA for:", wallet.toBase58());
    console.log("ATA address:", address.toBase58());

    const transaction = new Transaction().add(
        createAssociatedTokenAccountIdempotentInstruction(
        payer.publicKey,
        address,
        wallet,
        USDC_MINT,
        TOKEN_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID
        )
    );

    const signature = await provider.sendAndConfirm(
        transaction,
        [],
        {
        commitment: "confirmed",
        preflightCommitment: "confirmed",
        }
    );

    console.log("ATA transaction:", signature);

    const account = await getAccount(
        connection,
        address,
        "confirmed"
    );

    console.log("ATA successfully created");

    return account;
    }

  async function tokenBalance(
    address: PublicKey
  ): Promise<bigint> {
    const account = await getAccount(
      connection,
      address,
      "confirmed"
    );

    return account.amount;
  }

  async function groupState(testGroup: TestGroup) {
    return program.account.usdcGroup.fetch(
      testGroup.group,
      "confirmed"
    );
  }

  async function expectFailure(
    action: () => Promise<unknown>,
    expectedError?: string
  ) {
    let caught: unknown;

    try {
      await action();
    } catch (error) {
      caught = error;
    }

    expect(
      caught,
      "Transaction should have failed"
    ).to.not.equal(undefined);

    if (expectedError) {
      expect(String(caught)).to.include(expectedError);
    }
  }

  async function createGroup(
    name: string,
    fundingSeconds = 300,
    activationSeconds = 300,
    price = PRICE,
    maxMembers = 2
  ): Promise<TestGroup> {
    const id = new BN(nextGroupId++);

    const [group] =
      PublicKey.findProgramAddressSync(
        [
          Buffer.from("usdc_group"),
          organizer.publicKey.toBuffer(),
          id.toArrayLike(Buffer, "le", 8),
        ],
        program.programId
      );

    const [vault] =
      PublicKey.findProgramAddressSync(
        [
          Buffer.from("usdc_vault"),
          group.toBuffer(),
        ],
        program.programId
      );

    const now = await chainTime();
    const deadline = now + fundingSeconds;
    const activationDeadline =
      deadline + activationSeconds;

    await program.methods
      .createUsdcGroup(
        id,
        name,
        new BN(price),
        maxMembers,
        new BN(deadline),
        new BN(activationDeadline)
      )
      .accountsStrict({
        group,
        mint: USDC_MINT,
        vault,
        feeConfig: feePda(group),
        organizer: organizer.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram:
          ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([organizer])
      .rpc({ commitment: "confirmed" });

    return {
      id,
      group,
      vault,
      deadline,
      activationDeadline,
    };
  }

  async function join(
    testGroup: TestGroup,
    wallet: Keypair
  ) {
    return program.methods
      .joinUsdcGroup()
      .accountsStrict({
        group: testGroup.group,
        mint: USDC_MINT,
        vault: testGroup.vault,
        userTokenAccount: ata(wallet.publicKey),
        member: memberPda(
          testGroup.group,
          wallet.publicKey
        ),
        user: wallet.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([wallet])
      .rpc({ commitment: "confirmed" });
  }

  async function activate(
    testGroup: TestGroup,
    signer = organizer
  ) {
    return program.methods
      .markUsdcActivated()
      .accountsStrict({
        group: testGroup.group,
        organizer: signer.publicKey,
      })
      .signers([signer])
      .rpc({ commitment: "confirmed" });
  }

  async function confirm(
    testGroup: TestGroup,
    wallet: Keypair
  ) {
    return program.methods
      .confirmUsdcAccess()
      .accountsStrict({
        group: testGroup.group,
        member: memberPda(
          testGroup.group,
          wallet.publicKey
        ),
        user: wallet.publicKey,
      })
      .signers([wallet])
      .rpc({ commitment: "confirmed" });
  }

  async function release(testGroup: TestGroup, destination = treasury, config = feePda(testGroup.group)) {
    return program.methods
      .releaseUsdcFunds()
      .accountsStrict({
        group: testGroup.group,
        mint: USDC_MINT,
        vault: testGroup.vault,
        feeConfig: config,
        treasury: destination,
        treasuryTokenAccount: ata(destination),
        organizerTokenAccount: ata(
          organizer.publicKey
        ),
        organizer: organizer.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram:
          ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([organizer])
      .rpc({ commitment: "confirmed" });
  }

  async function cancel(testGroup: TestGroup) {
    return program.methods
      .cancelUsdcGroup()
      .accountsStrict({
        group: testGroup.group,
        user: outsider.publicKey,
      })
      .signers([outsider])
      .rpc({ commitment: "confirmed" });
  }

  async function refund(
    testGroup: TestGroup,
    wallet: Keypair
  ) {
    return program.methods
      .refundUsdc()
      .accountsStrict({
        group: testGroup.group,
        mint: USDC_MINT,
        vault: testGroup.vault,
        member: memberPda(
          testGroup.group,
          wallet.publicKey
        ),
        userTokenAccount: ata(wallet.publicKey),
        user: wallet.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram:
          ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([wallet])
      .rpc({ commitment: "confirmed" });
  }

  async function closeVault(testGroup: TestGroup) {
    return program.methods
      .closeUsdcVault()
      .accountsStrict({
        group: testGroup.group,
        mint: USDC_MINT,
        vault: testGroup.vault,
        organizer: organizer.publicKey,
        caller: outsider.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([outsider])
      .rpc({ commitment: "confirmed" });
  }

  before(async () => {
    // Prevent accidental execution on Devnet/Mainnet.
    const endpoint = new URL(connection.rpcEndpoint);
    console.log("RPC Endpoint:", connection.rpcEndpoint);
    console.log("RPC Hostname:", endpoint.hostname);

    if (
    ![
        "localhost",
        "127.0.0.1",
        "0.0.0.0",
        "[::1]",
    ].includes(endpoint.hostname)
    ) {
      throw new Error(
        "USDC tests must run on a local validator"
      );
    }

    const mint = await getMint(
      connection,
      USDC_MINT,
      "confirmed"
    );

    expect(mint.decimals).to.equal(6);

    console.log("USDC Mint loaded successfully");
    console.log("Mint decimals:", mint.decimals);
    console.log("Mint authority:", mint.mintAuthority?.toBase58());
    console.log(
    "Payer SOL balance:",
    (await connection.getBalance(
        payer.publicKey,
        "confirmed"
    )) / LAMPORTS_PER_SOL
    );

    expect(
      mint.mintAuthority?.toBase58()
    ).to.equal(payer.publicKey.toBase58());

    for (const wallet of [
      organizer,
      user1,
      user2,
      outsider,
    ]) {
      await fundWallet(wallet);

      const account = await createAta(
        wallet.publicKey
      );

      if (wallet !== organizer) {
        await mintTo(
          connection,
          payer,
          USDC_MINT,
          account.address,
          payer,
          INITIAL_BALANCE,
          [],
          { commitment: "confirmed" }
        );
      }
    }

    await createAta(treasury);
    console.log("Local USDC test wallets prepared");
  });

  describe("1. Successful USDC payment", () => {
    let group: TestGroup;

    it("Creates group and dedicated token vault", async () => {
      group = await createGroup("Spotify USDC");

      const state = await groupState(group);

      expect(state.name).to.equal("Spotify USDC");
      expect(state.paidMembers).to.equal(0);
      expect(state.confirmedMembers).to.equal(0);
      expect(state.refundedMembers).to.equal(0);
      expect(state.totalDeposited.toString()).to.equal("0");
      expect(state.vaultClosed).to.equal(false);
      expect(state.status).to.have.property("open");

      const vault = await getAccount(
        connection,
        group.vault,
        "confirmed"
      );

      expect(vault.mint.toBase58()).to.equal(
        USDC_MINT.toBase58()
      );

      expect(vault.owner.toBase58()).to.equal(
        group.group.toBase58()
      );

      expect(vault.amount.toString()).to.equal("0");
    });

    it("Rejects premature vault closure", async () => {
      await expectFailure(
        () => closeVault(group),
        "GroupNotSettled"
      );
    });

    it("Accepts first deposit with exact balances", async () => {
      const before = await tokenBalance(
        ata(user1.publicKey)
      );

      await join(group, user1);

      const after = await tokenBalance(
        ata(user1.publicKey)
      );

      expect((before - after).toString()).to.equal(
        PRICE.toString()
      );

      expect(
        (await tokenBalance(group.vault)).toString()
      ).to.equal(PRICE.toString());

      const state = await groupState(group);

      expect(state.paidMembers).to.equal(1);
      expect(state.totalDeposited.toString()).to.equal(
        PRICE.toString()
      );
    });

    it("Rejects duplicate membership", async () => {
      const before = await tokenBalance(group.vault);

      await expectFailure(() => join(group, user1));

      expect(
        (await tokenBalance(group.vault)).toString()
      ).to.equal(before.toString());
    });

    it("Rejects premature cancellation", async () => {
      await expectFailure(
        () => cancel(group),
        "DeadlineNotPassed"
      );
    });

    it("Accepts second deposit and becomes Funded", async () => {
      await join(group, user2);

      const state = await groupState(group);

      expect(state.paidMembers).to.equal(2);
      expect(state.status).to.have.property("funded");

      expect(state.totalDeposited.toString()).to.equal(
        (PRICE * 2).toString()
      );

      expect(
        (await tokenBalance(group.vault)).toString()
      ).to.equal((PRICE * 2).toString());
    });

    it("Rejects unauthorized activation", async () => {
      await expectFailure(
        () => activate(group, outsider),
        "Unauthorized"
      );
    });

    it("Allows organizer to activate subscription", async () => {
      await activate(group);

      expect(
        (await groupState(group)).status
      ).to.have.property("awaitingConfirmation");
    });

    it("Rejects release before confirmations", async () => {
      await expectFailure(
        () => release(group),
        "NotAllConfirmed"
      );
    });

    it("Accepts first confirmation", async () => {
      await confirm(group, user1);

      expect(
        (await groupState(group)).confirmedMembers
      ).to.equal(1);
    });

    it("Rejects duplicate confirmation", async () => {
      await expectFailure(
        () => confirm(group, user1),
        "AlreadyConfirmed"
      );
    });

    it("Accepts second confirmation", async () => {
      await confirm(group, user2);

      expect(
        (await groupState(group)).confirmedMembers
      ).to.equal(2);
    });

    it("Rejects substituted USDC treasury", async () => {
      await expectFailure(() => release(group, outsider.publicKey), "Unauthorized");
    });
    it("Rejects substituted USDC fee config", async () => {
      await expectFailure(() => release(group, treasury, feePda(outsider.publicKey)), "ConstraintSeeds");
    });
    it("Recreates organizer ATA and releases exact USDC", async () => {
      await closeAccount(
        connection,
        payer,
        ata(organizer.publicKey),
        organizer.publicKey,
        organizer,
        [],
        { commitment: "confirmed" }
      );

      expect(
        await connection.getAccountInfo(
          ata(organizer.publicKey),
          "confirmed"
        )
      ).to.equal(null);

      const treasuryBefore = await tokenBalance(ata(treasury));
      await release(group);
      expect((await tokenBalance(ata(treasury)) - treasuryBefore).toString()).to.equal("500000");

      expect(
        (
          await tokenBalance(
            ata(organizer.publicKey)
          )
        ).toString()
      ).to.equal((PRICE * 2 * 0.95).toString());

      expect(
        (await tokenBalance(group.vault)).toString()
      ).to.equal("0");

      const state = await groupState(group);

      expect(state.status).to.have.property("completed");
      expect(state.totalReleased.toString()).to.equal(
        (PRICE * 2).toString()
      );
      expect(state.totalRefunded.toString()).to.equal("0");
    });

    it("Rejects duplicate release", async () => {
      await expectFailure(
        () => release(group),
        "InvalidStatus"
      );
    });

    it("Closes vault and returns exact rent", async () => {
      const vaultInfo =
        await connection.getAccountInfo(
          group.vault,
          "confirmed"
        );

      expect(vaultInfo).to.not.equal(null);

      const before = await connection.getBalance(
        organizer.publicKey,
        "confirmed"
      );

      await closeVault(group);

      const after = await connection.getBalance(
        organizer.publicKey,
        "confirmed"
      );

      expect(after - before).to.equal(
        vaultInfo!.lamports
      );

      expect(
        await connection.getAccountInfo(
          group.vault,
          "confirmed"
        )
      ).to.equal(null);

      expect(
        (await groupState(group)).vaultClosed
      ).to.equal(true);
    });

    it("Rejects repeated vault closure", async () => {
      await expectFailure(() => closeVault(group));
    });
  });

  describe("2. Funding expiration and refund", () => {
    let group: TestGroup;

    it("Creates partially funded group", async () => {
      group = await createGroup(
        "Expired funding",
        15,
        30
      );

      await join(group, user1);

      expect(
        (await groupState(group)).paidMembers
      ).to.equal(1);
    });

    it("Cancels group after funding deadline", async () => {
      await waitUntil(group.deadline + 1);

      await cancel(group);

      expect(
        (await groupState(group)).status
      ).to.have.property("cancelled");
    });

    it("Rejects closure before refunds", async () => {
      await expectFailure(
        () => closeVault(group),
        "PendingRefunds"
      );
    });

    it("Refunds exact USDC and updates accounting", async () => {
      const before = await tokenBalance(
        ata(user1.publicKey)
      );

      await refund(group, user1);

      const after = await tokenBalance(
        ata(user1.publicKey)
      );

      expect((after - before).toString()).to.equal(
        PRICE.toString()
      );

      const state = await groupState(group);

      expect(state.refundedMembers).to.equal(1);

      expect(state.totalRefunded.toString()).to.equal(
        PRICE.toString()
      );

      expect(state.totalReleased.toString()).to.equal("0");

      expect(
        (await tokenBalance(group.vault)).toString()
      ).to.equal("0");
    });

    it("Rejects double refund", async () => {
      await expectFailure(
        () => refund(group, user1),
        "AlreadyRefunded"
      );
    });

    it("Closes vault after all refunds", async () => {
      await closeVault(group);

      expect(
        (await groupState(group)).vaultClosed
      ).to.equal(true);
    });
  });

  describe("3. Activation expiration", () => {
    let group: TestGroup;

    it("Creates fully funded and activated group", async () => {
      group = await createGroup(
        "Expired activation",
        15,
        15
      );

      await join(group, user1);
      await join(group, user2);
      await activate(group);
      await confirm(group, user1);

      expect(
        (await groupState(group)).confirmedMembers
      ).to.equal(1);
    });

    it("Cancels after activation deadline", async () => {
      await waitUntil(
        group.activationDeadline + 1
      );

      await cancel(group);

      expect(
        (await groupState(group)).status
      ).to.have.property("cancelled");
    });

    it("Refunds both members including confirmed member", async () => {
      const before1 = await tokenBalance(
        ata(user1.publicKey)
      );

      const before2 = await tokenBalance(
        ata(user2.publicKey)
      );

      await refund(group, user1);
      await refund(group, user2);

      const after1 = await tokenBalance(
        ata(user1.publicKey)
      );

      const after2 = await tokenBalance(
        ata(user2.publicKey)
      );

      expect((after1 - before1).toString()).to.equal(
        PRICE.toString()
      );

      expect((after2 - before2).toString()).to.equal(
        PRICE.toString()
      );

      const state = await groupState(group);

      expect(state.refundedMembers).to.equal(2);

      expect(state.totalRefunded.toString()).to.equal(
        (PRICE * 2).toString()
      );

      expect(state.totalReleased.toString()).to.equal("0");
    });

    it("Closes cancelled vault", async () => {
      await closeVault(group);

      expect(
        (await groupState(group)).vaultClosed
      ).to.equal(true);
    });
  });

  describe("4. Automatic ATA creation during refund", () => {
    let group: TestGroup;

    it("Deposits USDC and removes participant ATA", async () => {
      group = await createGroup(
        "Automatic ATA refund",
        15,
        30
      );

      await join(group, user2);

      const remaining = await tokenBalance(
        ata(user2.publicKey)
      );

      if (remaining > BigInt(0)) {
        await transfer(
          connection,
          payer,
          ata(user2.publicKey),
          ata(outsider.publicKey),
          user2,
          remaining,
          [],
          { commitment: "confirmed" }
        );
      }

      await closeAccount(
        connection,
        payer,
        ata(user2.publicKey),
        user2.publicKey,
        user2,
        [],
        { commitment: "confirmed" }
      );

      expect(
        await connection.getAccountInfo(
          ata(user2.publicKey),
          "confirmed"
        )
      ).to.equal(null);
    });

    it("Recreates missing ATA and refunds participant", async () => {
      await waitUntil(group.deadline + 1);

      await cancel(group);
      await refund(group, user2);

      expect(
        (
          await tokenBalance(
            ata(user2.publicKey)
          )
        ).toString()
      ).to.equal(PRICE.toString());

      expect(
        (await groupState(group)).refundedMembers
      ).to.equal(1);

      await closeVault(group);
    });
  });

  describe("5. Surplus token isolation", () => {
    let group: TestGroup;

    const SURPLUS = 2_000_000;

    it("Separates external transfers from deposits", async () => {
      group = await createGroup("Surplus test");

      await join(group, user1);
      await join(group, user2);

      const transaction = new Transaction().add(
        createTransferInstruction(
          ata(outsider.publicKey),
          group.vault,
          outsider.publicKey,
          SURPLUS
        )
      );

      const signature = await provider.sendAndConfirm(
        transaction,
        [outsider],
        {
            commitment: "confirmed",
            preflightCommitment: "confirmed",
            skipPreflight: false,
        }
        );

        console.log("Surplus transfer signature:", signature);

        const transferResult = await connection.getTransaction(
        signature,
        {
            commitment: "confirmed",
            maxSupportedTransactionVersion: 0,
        }
        );

        expect(transferResult).to.not.equal(null);
        expect(transferResult!.meta?.err).to.equal(null);

        console.log(
        "Vault balance after external transfer:",
        (await tokenBalance(group.vault)).toString()
        );

      const state = await groupState(group);

      expect(state.totalDeposited.toString()).to.equal(
        (PRICE * 2).toString()
      );

      expect(
        (await tokenBalance(group.vault)).toString()
      ).to.equal(
        (PRICE * 2 + SURPLUS).toString()
      );
    });

    it("Releases deposits without transferring surplus", async () => {
      await activate(group);
      await confirm(group, user1);
      await confirm(group, user2);

      const before = await tokenBalance(
        ata(organizer.publicKey)
      );

      await release(group);

      const after = await tokenBalance(
        ata(organizer.publicKey)
      );

      expect((after - before).toString()).to.equal(
        (PRICE * 2 * 0.95).toString()
      );

      expect(
        (await tokenBalance(group.vault)).toString()
      ).to.equal(SURPLUS.toString());
    });

    it("Rejects closing a non-empty vault", async () => {
      await expectFailure(
        () => closeVault(group),
        "VaultNotEmpty"
      );

      expect(
        (await groupState(group)).vaultClosed
      ).to.equal(false);
    });
  });

  describe("6. Input validation", () => {
    it("Rejects zero subscription price", async () => {
      await expectFailure(
        () => createGroup("Zero price", 300, 300, 0),
        "InvalidPrice"
      );
    });

    it("Rejects invalid member count", async () => {
      await expectFailure(
        () => createGroup(
          "Invalid members",
          300,
          300,
          PRICE,
          1
        ),
        "InvalidMemberCount"
      );
    });

    it("Rejects empty subscription name", async () => {
      await expectFailure(
        () => createGroup(""),
        "EmptyName"
      );
    });
  });
});
