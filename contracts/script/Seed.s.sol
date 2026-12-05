// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {PayeeRegistry} from "../src/PayeeRegistry.sol";

/**
 * @notice Registers the demo institutions (school, clinic, pharmacy, landlord) in
 *         PayeeRegistry using the attestor key. P0 funding requires every Errand payee
 *         to already be Active in the registry with a matching category.
 *
 *         Run from the contracts/ directory with legacy (type-0) transactions:
 *           forge script script/Seed.s.sol:SeedScript \
 *             --rpc-url https://rpc-test.qday.info --legacy --broadcast
 *
 *         Required env: PAYEE_REGISTRY_ADDRESS + (ATTESTOR_PRIVATE_KEY or DEPLOYER_PRIVATE_KEY).
 *         Optional env: PAYEE_SCHOOL_ADDRESS / PAYEE_CLINIC_ADDRESS / PAYEE_PHARMACY_ADDRESS /
 *         PAYEE_LANDLORD_ADDRESS to point at wallets you actually control for a live claim demo.
 */
contract SeedScript is Script {
    function run() external {
        uint256 attestorPk = vm.envOr("ATTESTOR_PRIVATE_KEY", uint256(0));
        if (attestorPk == 0) {
            attestorPk = vm.envUint("DEPLOYER_PRIVATE_KEY");
        }

        address registryAddr = vm.envAddress("PAYEE_REGISTRY_ADDRESS");
        PayeeRegistry registry = PayeeRegistry(registryAddr);

        address school = vm.envOr(
            "PAYEE_SCHOOL_ADDRESS",
            address(0x1111111111111111111111111111111111110001)
        );
        address clinic = vm.envOr(
            "PAYEE_CLINIC_ADDRESS",
            address(0x1111111111111111111111111111111111110003)
        );
        address pharmacy = vm.envOr(
            "PAYEE_PHARMACY_ADDRESS",
            address(0x1111111111111111111111111111111111110002)
        );
        address landlord = vm.envOr(
            "PAYEE_LANDLORD_ADDRESS",
            address(0x1111111111111111111111111111111111110004)
        );

        vm.startBroadcast(attestorPk);

        registry.registerPayee(
            school,
            registry.CATEGORY_SCHOOL(),
            keccak256("CAC-GREENFIELD-001"),
            "Greenfield College Ltd"
        );
        registry.registerPayee(
            clinic,
            registry.CATEGORY_CLINIC(),
            keccak256("HEFAMAA-STNIC-014"),
            "St. Nicholas Clinic Lagos"
        );
        registry.registerPayee(
            pharmacy,
            registry.CATEGORY_PHARMACY(),
            keccak256("PCN-IKORODU-009"),
            "Ikorodu Community Pharmacy Ltd"
        );
        registry.registerPayee(
            landlord,
            registry.CATEGORY_LANDLORD(),
            keccak256("LASRERA-ADETOLA-021"),
            "Adetola Properties Ltd"
        );

        vm.stopBroadcast();

        console2.log("Seeded PayeeRegistry:", registryAddr);
        console2.log("  School   :", school);
        console2.log("  Clinic   :", clinic);
        console2.log("  Pharmacy :", pharmacy);
        console2.log("  Landlord :", landlord);
    }
}
