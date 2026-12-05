// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {PayeeRegistry} from "../src/PayeeRegistry.sol";
import {WotsVerifier} from "../src/WotsVerifier.sol";
import {AgentPolicy} from "../src/AgentPolicy.sol";
import {ErrandVault} from "../src/ErrandVault.sol";
import {PasskeyGuardianFactory} from "../src/PasskeyGuardianFactory.sol";

/**
 * @notice Deploy all Idira contracts to Aevum Testnet (chain 44005).
 *         Always run with --legacy (type-0 transactions) for Aevum compatibility.
 */
contract DeployScript is Script {
    address internal constant AEVUM_TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;
    address internal constant AEVUM_ENTRYPOINT_V07 = 0x0000000071727De22E5E9d8BAf0edAc6f37da032;

    function run() external {
        uint256 deployerPk = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer = vm.addr(deployerPk);
        address attestor = vm.envOr("ATTESTOR_ADDRESS", deployer);
        address tusd8 = vm.envOr("TUSD8_ADDRESS", AEVUM_TUSD8);
        address entryPoint = vm.envOr("ENTRYPOINT_V07_ADDRESS", AEVUM_ENTRYPOINT_V07);

        vm.startBroadcast(deployerPk);

        PayeeRegistry registry = new PayeeRegistry(attestor);
        WotsVerifier wots = new WotsVerifier();
        AgentPolicy agentPolicy = new AgentPolicy();
        ErrandVault vault = new ErrandVault(
            tusd8,
            address(registry),
            address(wots),
            address(agentPolicy)
        );
        PasskeyGuardianFactory passkeyFactory = new PasskeyGuardianFactory(entryPoint);

        vm.stopBroadcast();

        console2.log("Deployer:", deployer);
        console2.log("PayeeRegistry:", address(registry));
        console2.log("WotsVerifier:", address(wots));
        console2.log("AgentPolicy:", address(agentPolicy));
        console2.log("ErrandVault:", address(vault));
        console2.log("PasskeyGuardianFactory:", address(passkeyFactory));
    }
}
