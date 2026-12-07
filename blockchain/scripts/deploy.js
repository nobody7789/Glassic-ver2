const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const schoolWallet = process.env.SCHOOL_WALLET_ADDRESS || deployer.address;

  console.log("Deploying TuitionPayment...");
  console.log("Deployer address:", deployer.address);
  console.log("School wallet:", schoolWallet);

  const balance = await hre.ethers.provider.getBalance(deployer.address);
  console.log("Deployer balance:", hre.ethers.formatEther(balance), "ETH");

  const TuitionPayment = await hre.ethers.getContractFactory("TuitionPayment");
  const contract = await TuitionPayment.deploy(schoolWallet);
  await contract.waitForDeployment();

  const contractAddress = await contract.getAddress();
  const network = await hre.ethers.provider.getNetwork();

  console.log("--------------------------------------------------");
  console.log("TuitionPayment deployed successfully!");
  console.log("Contract Address:", contractAddress);
  console.log("Network:", hre.network.name, `(chainId: ${network.chainId})`);
  console.log("--------------------------------------------------");

  // Save deployment info for reference
  const deploymentInfo = {
    contractAddress,
    schoolWallet,
    deployer: deployer.address,
    network: hre.network.name,
    chainId: Number(network.chainId),
    deployedAt: new Date().toISOString(),
  };

  const outPath = path.join(__dirname, "..", "deployment.json");
  fs.writeFileSync(outPath, JSON.stringify(deploymentInfo, null, 2));
  console.log("Saved deployment info to:", outPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
