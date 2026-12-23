import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { CoshareWeb3 } from "../target/types/coshare_web3";
import { expect } from "chai";

describe("CoShare Web3", () => {
  const envProvider = anchor.AnchorProvider.env();

  const provider = new anchor.AnchorProvider(
    envProvider.connection,
    envProvider.wallet,
    {
      commitment: "confirmed",
      preflightCommitment: "confirmed",
    }
  );

  anchor.setProvider(provider);

  const program = anchor.workspace
    .coshareWeb3 as Program<CoshareWeb3>;

  const connection = provider.connection;

  const rpcOptions = {
    commitment: "confirmed" as const,
    preflightCommitment: "confirmed" as const,
  };

  const organizerWallet = anchor.web3.Keypair.generate();
  const user1 = anchor.web3.Keypair.generate();
  const user2 = anchor.web3.Keypair.generate();
  const outsider = anchor.web3.Keypair.generate();

  const organizer = organizerWallet.publicKey;

  const price = new anchor.BN(100_000_000);
  const maxMembers = 2;

  const systemProgram =
    anchor.web3.SystemProgram.programId;

  const treasury = new anchor.web3.PublicKey("CQCZKy1Z8NaY7xAkZuB9zh8QAwWjZW2qU58FyRRLNRTD");
  function feePda(group: anchor.web3.PublicKey) {
    return anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("fee"), group.toBuffer()], program.programId
    )[0];
  }
  const baseId = Date.now();

  // Generate Group and Vault PDAs
  function deriveGroup(id: number) {
    const groupId = new anchor.BN(id);

    const [group] =
      anchor.web3.PublicKey.findProgramAddressSync(
        [
          Buffer.from("group"),
          organizer.toBuffer(),
          groupId.toArrayLike(Buffer, "le", 8),
        ],
        program.programId
      );

    const [vault] =
      anchor.web3.PublicKey.findProgramAddressSync(
        [
          Buffer.from("vault"),
          group.toBuffer(),
        ],
        program.programId
      );

    return { groupId, group, vault };
  }

  // Generate Member PDA
  function deriveMember(
    group: anchor.web3.PublicKey,
    wallet: anchor.web3.PublicKey
  ) {
    const [member] =
      anchor.web3.PublicKey.findProgramAddressSync(
        [
          Buffer.from("member"),
          group.toBuffer(),
          wallet.toBuffer(),
        ],
        program.programId
      );

    return member;
  }

  // Three independent subscription groups
  const main = deriveGroup(baseId);
  const refundGroup = deriveGroup(baseId + 1);
  const expiredGroup = deriveGroup(baseId + 2);

  const member1 = deriveMember(
    main.group,
    user1.publicKey
  );

  const member2 = deriveMember(
    main.group,
    user2.publicKey
  );

  const refundMember = deriveMember(
    refundGroup.group,
    user1.publicKey
  );

  let refundDeadline = 0;

  // Get blockchain time
  async function chainTime(): Promise<number> {
    const slot = await connection.getSlot("confirmed");
    const time = await connection.getBlockTime(slot);

    if (time === null) {
      throw new Error("Cannot read blockchain time");
    }

    return time;
  }

  // Wait until blockchain reaches deadline
  async function waitUntil(deadline: number) {
    for (let i = 0; i < 180; i++) {
      if ((await chainTime()) >= deadline) {
        return;
      }

      await new Promise((resolve) =>
        setTimeout(resolve, 500)
      );
    }

    throw new Error("Deadline waiting timeout");
  }

  // Fund test wallets
  async function fundWallet(
    wallet: anchor.web3.PublicKey,
    amount: number
  ) {
    const signature = await connection.requestAirdrop(
      wallet,
      amount * anchor.web3.LAMPORTS_PER_SOL
    );

    const result = await connection.confirmTransaction(
      signature,
      "confirmed"
    );

    expect(result.value.err).to.equal(null);
  }

  // Read exact transaction balance change
  async function getBalanceChange(
    signature: string,
    publicKey: anchor.web3.PublicKey
  ): Promise<number> {
    let transaction = await connection.getTransaction(
      signature,
      {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      }
    );

    for (let i = 0; i < 20 && !transaction; i++) {
      await new Promise((resolve) =>
        setTimeout(resolve, 250)
      );

      transaction = await connection.getTransaction(
        signature,
        {
          commitment: "confirmed",
          maxSupportedTransactionVersion: 0,
        }
      );
    }

    expect(transaction).to.not.equal(null);
    expect(transaction!.meta).to.not.equal(null);

    const meta = transaction!.meta!;

    expect(meta.err).to.equal(null);

    const keys =
      transaction!.transaction.message.getAccountKeys();

    const index = keys.staticAccountKeys.findIndex(
      (key) => key.equals(publicKey)
    );

    expect(index).to.be.greaterThan(-1);

    const before = meta.preBalances[index];
    const after = meta.postBalances[index];

    expect(Number.isSafeInteger(before)).to.equal(true);
    expect(Number.isSafeInteger(after)).to.equal(true);

    return after - before;
  }

  // Verify expected transaction failure
  async function expectFailure(
    action: () => Promise<unknown>,
    expectedErrors: string[]
  ) {
    let caughtError: any = null;

    try {
      await action();
    } catch (error) {
      caughtError = error;
    }

    expect(
      caughtError,
      "Transaction should have failed"
    ).to.not.equal(null);

    const errorCode =
      caughtError?.error?.errorCode?.code || "";

    const logs = Array.isArray(caughtError?.logs)
      ? caughtError.logs.join("\n")
      : "";

    const errorText =
      `${errorCode} ${String(caughtError)} ${logs}`;

    const matches = expectedErrors.some((message) =>
      errorText.toLowerCase().includes(
        message.toLowerCase()
      )
    );

    expect(
      matches,
      `Unexpected error: ${errorText}`
    ).to.equal(true);

    console.log(
      "Expected rejection:",
      errorCode || expectedErrors[0]
    );
  }

  // Create subscription helper
  async function createGroup(
    data: ReturnType<typeof deriveGroup>,
    name: string,
    deadline: number,
    activationDeadline: number
  ) {
    return program.methods
      .createGroup(
        data.groupId,
        name,
        price,
        maxMembers,
        new anchor.BN(deadline),
        new anchor.BN(activationDeadline)
      )
      .accountsStrict({
        group: data.group,
        vault: data.vault,
        feeConfig: feePda(data.group),
        organizer,
        systemProgram,
      })
      .signers([organizerWallet])
      .rpc(rpcOptions);
  }

  // Join subscription helper
  async function joinGroup(
    data: ReturnType<typeof deriveGroup>,
    user: anchor.web3.Keypair
  ) {
    const member = deriveMember(
      data.group,
      user.publicKey
    );

    return program.methods
      .joinGroup()
      .accountsStrict({
        group: data.group,
        vault: data.vault,
        member,
        user: user.publicKey,
        systemProgram,
      })
      .signers([user])
      .rpc(rpcOptions);
  }

  // Activate subscription helper
  async function activateGroup(
    data: ReturnType<typeof deriveGroup>,
    signer: anchor.web3.Keypair
  ) {
    return program.methods
      .markActivated()
      .accountsStrict({
        group: data.group,
        organizer: signer.publicKey,
      })
      .signers([signer])
      .rpc(rpcOptions);
  }

  // Confirm access helper
  async function confirmAccess(
    data: ReturnType<typeof deriveGroup>,
    user: anchor.web3.Keypair
  ) {
    return program.methods
      .confirmAccess()
      .accountsStrict({
        group: data.group,
        member: deriveMember(
          data.group,
          user.publicKey
        ),
        user: user.publicKey,
      })
      .signers([user])
      .rpc(rpcOptions);
  }

  // Release funds helper
  async function releaseFunds(
    data: ReturnType<typeof deriveGroup>,
    destination = treasury,
    config = feePda(data.group)
  ) {
    return program.methods
      .releaseFunds()
      .accountsStrict({
        group: data.group,
        vault: data.vault,
        feeConfig: config,
        treasury: destination,
        organizer,
      })
      .signers([organizerWallet])
      .rpc(rpcOptions);
  }

  // Cancel subscription helper
  async function cancelGroup(
    data: ReturnType<typeof deriveGroup>
  ) {
    return program.methods
      .cancelGroup()
      .accountsStrict({
        group: data.group,
        user: outsider.publicKey,
      })
      .signers([outsider])
      .rpc(rpcOptions);
  }

  // Refund helper
  async function refund(
    data: ReturnType<typeof deriveGroup>,
    user: anchor.web3.Keypair
  ) {
    return program.methods
      .refund()
      .accountsStrict({
        group: data.group,
        vault: data.vault,
        member: deriveMember(
          data.group,
          user.publicKey
        ),
        user: user.publicKey,
      })
      .signers([user])
      .rpc(rpcOptions);
  }

  const endpoint = new URL(connection.rpcEndpoint);

  before(async () => {
    const endpoint = new URL(connection.rpcEndpoint);

    console.log("SOL RPC:", connection.rpcEndpoint);

    if (
      ![
        "localhost",
        "127.0.0.1",
        "0.0.0.0",
        "[::1]",
      ].includes(endpoint.hostname)
    ) {
      throw new Error("Local validator only");
    }

    await fundWallet(organizer, 5);
    await fundWallet(user1.publicKey, 2);
    await fundWallet(user2.publicKey, 2);
    await fundWallet(outsider.publicKey, 2);
    await fundWallet(treasury, 1);

    console.log("Organizer balance:",
      await connection.getBalance(organizer, "confirmed")
    );

    console.log("Treasury balance:",
      await connection.getBalance(treasury, "confirmed")
    );

    console.log("Local SOL test wallets prepared");
  });

  // TEST 1
  it("Creates a subscription group and vault", async () => {
    const now = await chainTime();

    await createGroup(
      main,
      "Spotify Premium",
      now + 3600,
      now + 7200
    );

    const group =
      await program.account.group.fetch(main.group);

    const vault =
      await program.account.vault.fetch(main.vault);

    expect(group.name).to.equal("Spotify Premium");

    expect(group.organizer.toBase58())
      .to.equal(organizer.toBase58());

    expect(group.pricePerMember.toNumber())
      .to.equal(price.toNumber());

    expect(group.maxMembers).to.equal(maxMembers);
    expect(group.paidMembers).to.equal(0);
    expect(group.confirmedMembers).to.equal(0);

    expect(group.status)
      .to.deep.equal({ open: {} });

    expect(vault.group.toBase58())
      .to.equal(main.group.toBase58());
  });

  // TEST 2
  it("First member joins and deposits SOL", async () => {
    const tx = await joinGroup(main, user1);

    expect(await getBalanceChange(tx, main.vault))
      .to.equal(price.toNumber());

    const group =
      await program.account.group.fetch(main.group);

    const member =
      await program.account.member.fetch(member1);

    expect(group.paidMembers).to.equal(1);

    expect(group.status)
      .to.deep.equal({ open: {} });

    expect(member.amountPaid.toNumber())
      .to.equal(price.toNumber());

    expect(member.wallet.toBase58())
      .to.equal(user1.publicKey.toBase58());

    expect(member.group.toBase58())
      .to.equal(main.group.toBase58());

    expect(member.confirmed).to.equal(false);
    expect(member.refunded).to.equal(false);
  });

  // TEST 3
  it("Rejects duplicate membership", async () => {
    const before = await connection.getBalance(
      main.vault,
      "confirmed"
    );

    await expectFailure(
      () => joinGroup(main, user1),
      [
        "already in use",
        "already initialized",
        "AccountAlreadyInitialized",
      ]
    );

    const after = await connection.getBalance(
      main.vault,
      "confirmed"
    );

    const group =
      await program.account.group.fetch(main.group);

    expect(after).to.equal(before);
    expect(group.paidMembers).to.equal(1);
  });

  // TEST 4
  it("Second member joins and group becomes funded", async () => {
    const tx = await joinGroup(main, user2);

    expect(await getBalanceChange(tx, main.vault))
      .to.equal(price.toNumber());

    const group =
      await program.account.group.fetch(main.group);

    const member =
      await program.account.member.fetch(member2);

    expect(group.paidMembers).to.equal(maxMembers);

    expect(group.status)
      .to.deep.equal({ funded: {} });

    expect(member.amountPaid.toNumber())
      .to.equal(price.toNumber());

    expect(member.wallet.toBase58())
      .to.equal(user2.publicKey.toBase58());

    expect(member.group.toBase58())
      .to.equal(main.group.toBase58());

    expect(member.confirmed).to.equal(false);
    expect(member.refunded).to.equal(false);
  });

  // TEST 5
  it("Rejects activation by unauthorized user", async () => {
    await expectFailure(
      () => activateGroup(main, outsider),
      [
        "Unauthorized",
        "ConstraintHasOne",
      ]
    );

    const group =
      await program.account.group.fetch(main.group);

    expect(group.status)
      .to.deep.equal({ funded: {} });
  });

  // TEST 6
  it("Organizer activates the subscription", async () => {
    await activateGroup(main, organizerWallet);

    const group =
      await program.account.group.fetch(main.group);

    expect(group.status)
      .to.deep.equal({
        awaitingConfirmation: {},
      });
  });

  // TEST 7
  it("Rejects release before all members confirm", async () => {
    const before = await connection.getBalance(
      main.vault,
      "confirmed"
    );

    await expectFailure(
      () => releaseFunds(main),
      ["NotAllConfirmed"]
    );

    const after = await connection.getBalance(
      main.vault,
      "confirmed"
    );

    expect(after).to.equal(before);
  });

  // TEST 8
  it("First member confirms access", async () => {
    await confirmAccess(main, user1);

    const group =
      await program.account.group.fetch(main.group);

    const member =
      await program.account.member.fetch(member1);

    expect(member.confirmed).to.equal(true);
    expect(group.confirmedMembers).to.equal(1);
  });

  // TEST 9
  it("Rejects duplicate access confirmation", async () => {
    await expectFailure(
      () => confirmAccess(main, user1),
      ["AlreadyConfirmed"]
    );

    const group =
      await program.account.group.fetch(main.group);

    expect(group.confirmedMembers).to.equal(1);
  });

  // TEST 10
  it("Second member confirms access", async () => {
    await confirmAccess(main, user2);

    const group =
      await program.account.group.fetch(main.group);

    const member =
      await program.account.member.fetch(member2);

    expect(member.confirmed).to.equal(true);

    expect(group.confirmedMembers)
      .to.equal(maxMembers);
  });

  it("Rejects substituted SOL treasury", async () => {
    await expectFailure(() => releaseFunds(main, outsider.publicKey), ["Unauthorized", "ConstraintAddress"]);
  });
  it("Rejects substituted SOL fee config", async () => {
    await expectFailure(() => releaseFunds(main, treasury, feePda(refundGroup.group)), ["ConstraintSeeds"]);
  });
  // TEST 11
  it("Releases funds to the organizer", async () => {
    const tx = await releaseFunds(main);

    const totalAmount =
      price.toNumber() * maxMembers;

    const vaultChange = await getBalanceChange(
      tx,
      main.vault
    );

    const organizerChange = await getBalanceChange(
      tx,
      organizer
    );

    expect(vaultChange).to.equal(-totalAmount);
    expect(organizerChange).to.equal(totalAmount * 0.95);
    expect(await getBalanceChange(tx, treasury)).to.equal(totalAmount * 0.05);

    const group =
      await program.account.group.fetch(main.group);

    expect(group.status)
      .to.deep.equal({ completed: {} });

    const vaultAccount =
      await connection.getAccountInfo(
        main.vault,
        "confirmed"
      );

    expect(vaultAccount).to.not.equal(null);

    const rentExemptBalance =
      await connection.getMinimumBalanceForRentExemption(
        vaultAccount!.data.length
      );

    expect(vaultAccount!.lamports)
      .to.equal(rentExemptBalance);

    console.log("Released: 0.19 SOL; fee: 0.01 SOL");
  });

  // TEST 12
  it("Rejects duplicate release of funds", async () => {
    await expectFailure(
      () => releaseFunds(main),
      ["InvalidStatus"]
    );

    const group =
      await program.account.group.fetch(main.group);

    expect(group.status)
      .to.deep.equal({ completed: {} });
  });

  // TEST 13
  it("Rejects cancellation before funding deadline", async () => {
    const now = await chainTime();

    refundDeadline = now + 15;

    await createGroup(
      refundGroup,
      "YouTube Premium",
      refundDeadline,
      refundDeadline + 60
    );

    await joinGroup(refundGroup, user1);

    await expectFailure(
      () => cancelGroup(refundGroup),
      ["DeadlineNotPassed"]
    );

    const group =
      await program.account.group.fetch(
        refundGroup.group
      );

    expect(group.status)
      .to.deep.equal({ open: {} });

    expect(group.paidMembers).to.equal(1);
  });

  // TEST 14
  it("Cancels an incomplete group after deadline", async () => {
    console.log("Waiting for funding deadline...");

    await waitUntil(refundDeadline);

    await cancelGroup(refundGroup);

    const group =
      await program.account.group.fetch(
        refundGroup.group
      );

    expect(group.status)
      .to.deep.equal({ cancelled: {} });

    console.log("Group status: Cancelled");
  });

  // TEST 15
  it("Refunds SOL to the member", async () => {
    const tx = await refund(refundGroup, user1);

    const vaultChange = await getBalanceChange(
      tx,
      refundGroup.vault
    );

    const userChange = await getBalanceChange(
      tx,
      user1.publicKey
    );

    expect(vaultChange)
      .to.equal(-price.toNumber());

    expect(userChange)
      .to.equal(price.toNumber());

    const member =
      await program.account.member.fetch(refundMember);

    expect(member.refunded).to.equal(true);

    const vaultAccount =
      await connection.getAccountInfo(
        refundGroup.vault,
        "confirmed"
      );

    expect(vaultAccount).to.not.equal(null);

    const rentExemptBalance =
      await connection.getMinimumBalanceForRentExemption(
        vaultAccount!.data.length
      );

    expect(vaultAccount!.lamports)
      .to.equal(rentExemptBalance);

    console.log("Refunded: 0.1 SOL");
  });

  // TEST 16
  it("Rejects duplicate refund", async () => {
    await expectFailure(
      () => refund(refundGroup, user1),
      ["AlreadyRefunded"]
    );

    const member =
      await program.account.member.fetch(refundMember);

    expect(member.refunded).to.equal(true);
  });

  // TEST 17
  it("Cancels a funded group after activation deadline and refunds members", async () => {
    const now = await chainTime();

    const fundingDeadline = now + 15;
    const activationDeadline = now + 25;

    await createGroup(
      expiredGroup,
      "Apple Music",
      fundingDeadline,
      activationDeadline
    );

    await joinGroup(expiredGroup, user1);
    await joinGroup(expiredGroup, user2);

    let group =
      await program.account.group.fetch(
        expiredGroup.group
      );

    expect(group.status)
      .to.deep.equal({ funded: {} });

    await activateGroup(
      expiredGroup,
      organizerWallet
    );

    group =
      await program.account.group.fetch(
        expiredGroup.group
      );

    expect(group.status)
      .to.deep.equal({
        awaitingConfirmation: {},
      });

    // Only one member confirms access
    await confirmAccess(expiredGroup, user1);

    group =
      await program.account.group.fetch(
        expiredGroup.group
      );

    expect(group.confirmedMembers).to.equal(1);

    console.log(
      "Waiting for activation deadline..."
    );

    await waitUntil(activationDeadline);

    await cancelGroup(expiredGroup);

    group =
      await program.account.group.fetch(
        expiredGroup.group
      );

    expect(group.status)
      .to.deep.equal({ cancelled: {} });

    // Refund both participants
    for (const user of [user1, user2]) {
      const tx = await refund(expiredGroup, user);

      expect(
        await getBalanceChange(
          tx,
          expiredGroup.vault
        )
      ).to.equal(-price.toNumber());

      expect(
        await getBalanceChange(
          tx,
          user.publicKey
        )
      ).to.equal(price.toNumber());

      const member =
        await program.account.member.fetch(
          deriveMember(
            expiredGroup.group,
            user.publicKey
          )
        );

      expect(member.refunded).to.equal(true);
    }

    const vaultAccount =
      await connection.getAccountInfo(
        expiredGroup.vault,
        "confirmed"
      );

    expect(vaultAccount).to.not.equal(null);

    const rentExemptBalance =
      await connection.getMinimumBalanceForRentExemption(
        vaultAccount!.data.length
      );

    expect(vaultAccount!.lamports)
      .to.equal(rentExemptBalance);

    console.log("Both members refunded");
    console.log("Total refunded: 0.2 SOL");
  });
});
