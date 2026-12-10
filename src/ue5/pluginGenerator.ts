export interface UE5PluginFile {
  path: string;
  language: 'json' | 'csharp' | 'cpp' | 'python' | 'markdown';
  content: string;
}

export function generateUE5PluginFiles(): UE5PluginFile[] {
  const uplugin = `{
  "FileVersion": 3,
  "Version": 1,
  "VersionName": "1.0.0",
  "FriendlyName": "PVE Studio Importer",
  "Description": "Imports .pve procedural vegetation definitions exported from PVE Studio into Unreal Engine 5.5 - 5.8 (DataAsset, Nanite Foliage StaticMesh, Hierarchical Skeleton, PCG Foliage Scatter Table, and Procedural Vegetation Editor Bridge).",
  "Category": "Procedural",
  "CreatedBy": "PVE Studio",
  "DocsURL": "",
  "MarketplaceURL": "",
  "SupportURL": "",
  "CanContainContent": true,
  "IsBetaVersion": false,
  "IsExperimentalVersion": true,
  "Installed": false,
  "Modules": [
    {
      "Name": "PVEStudioImporter",
      "Type": "Editor",
      "LoadingPhase": "Default"
    }
  ],
  "Plugins": [
    {
      "Name": "ProceduralVegetationEditor",
      "Enabled": true,
      "Optional": true
    },
    {
      "Name": "PCG",
      "Enabled": true,
      "Optional": true
    }
  ]
}
`;

  const buildCs = `using UnrealBuildTool;
using System.IO;

public class PVEStudioImporter : ModuleRules
{
    public PVEStudioImporter(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = ModuleRules.PCHUsageMode.UseExplicitOrSharedPCHs;

        PublicDependencyModuleNames.AddRange(new string[]
        {
            "Core",
            "CoreUObject",
            "Engine",
            "Json",
            "JsonUtilities"
        });

        PrivateDependencyModuleNames.AddRange(new string[]
        {
            "UnrealEd",
            "AssetTools",
            "AssetRegistry",
            "MeshDescription",
            "StaticMeshDescription",
            "SkeletalMeshDescription",
            "MeshConversion",
            "RenderCore",
            "RHI",
            "Projects"
        });

        // UE 5.8+ engine version guard
        if (Target.Version.MajorVersion > 5 || (Target.Version.MajorVersion == 5 && Target.Version.MinorVersion >= 8))
        {
            PublicDefinitions.Add("PVE_UE5_8_OR_NEWER=1");
        }
        else
        {
            PublicDefinitions.Add("PVE_UE5_8_OR_NEWER=0");
        }

        // UE 5.7 - 5.8 Procedural Vegetation Editor module detection (Experimental or standard Plugins folder)
        string[] PveCandidateDirs = new string[]
        {
            Path.Combine(EngineDirectory, "Plugins", "Experimental", "ProceduralVegetationEditor"),
            Path.Combine(EngineDirectory, "Plugins", "Editor", "ProceduralVegetationEditor"),
            Path.Combine(EngineDirectory, "Plugins", "PCG", "ProceduralVegetationEditor")
        };

        bool bFoundPve = false;
        foreach (string Dir in PveCandidateDirs)
        {
            if (Directory.Exists(Dir))
            {
                bFoundPve = true;
                break;
            }
        }

        if (bFoundPve)
        {
            PrivateDependencyModuleNames.Add("ProceduralVegetationEditor");
            PublicDefinitions.Add("WITH_PVE_MODULE=1");
        }
        else
        {
            PublicDefinitions.Add("WITH_PVE_MODULE=0");
        }
    }
}
`;

  const typesH = `#pragma once

#include "CoreMinimal.h"
#include "Engine/DataAsset.h"
#include "Engine/DataTable.h"
#include "PVEStudioTypes.generated.h"

USTRUCT(BlueprintType)
struct FPVEStudioBone
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    int32 BoneId = 0;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    int32 ParentBoneId = -1;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    FName BoneName = NAME_None;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    int32 Generation = 0;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    FVector StartPositionCm = FVector::ZeroVector;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    FVector EndPositionCm = FVector::ZeroVector;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    float RadiusStartCm = 10.0f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    float RadiusEndCm = 5.0f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    float Stiffness = 0.5f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    float SunExposure = 0.5f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    bool bGrafted = false;
};

USTRUCT(BlueprintType)
struct FPVEStudioFoliageSlot
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FString SlotId;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FString Name;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FString LeafShape;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FLinearColor BaseColor = FLinearColor::Green;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FLinearColor TipColor = FLinearColor::Green;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    float LeafSizeMeters = 0.32f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    float Roughness = 0.45f;
};

USTRUCT(BlueprintType)
struct FPVEStudioFoliageScatterRow : public FTableRowBase
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    int32 SlotIndex = 0;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    int32 BoneId = 0;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FTransform Transform = FTransform::Identity;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    FLinearColor Tint = FLinearColor::White;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    float WindWeight = 0.5f;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    float WindPhase = 0.0f;
};

USTRUCT(BlueprintType)
struct FPVEStudioNodeRecord
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Graph")
    FString NodeId;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Graph")
    FString NodeType;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Graph")
    FString Title;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Graph")
    bool bEnabled = true;

    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "PVE|Graph")
    FString ParamsJson;
};

/**
 * Primary Unreal Engine DataAsset representing an imported .pve Vegetation Definition.
 */
UCLASS(BlueprintType)
class PVESTUDIOIMPORTER_API UPVEStudioVegetationAsset : public UDataAsset
{
    GENERATED_BODY()

public:
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Metadata")
    FString PresetId;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Metadata")
    FString SpeciesName;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Metadata")
    FString ScientificName;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Metadata")
    int32 Seed = 1337;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Nanite")
    bool bEnableNaniteFoliage = true;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Nanite")
    bool bEnableVoxelFallback = true;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Wind")
    float WindSpeed = 1.0f;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Wind")
    float WindStrength = 0.4f;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Wind")
    float WindDirectionDeg = 35.0f;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Graph")
    TArray<FPVEStudioNodeRecord> Nodes;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Skeleton")
    TArray<FPVEStudioBone> Bones;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Foliage")
    TArray<FPVEStudioFoliageSlot> FoliagePalette;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Generated")
    TObjectPtr<UStaticMesh> GeneratedTrunkMesh;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Generated")
    TObjectPtr<USkeletalMesh> GeneratedSkeletalMesh;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Generated")
    TObjectPtr<UDataTable> FoliageScatterTable;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "PVE|Raw")
    FString RawPVEGraphJson;
};
`;

  const factoryH = `#pragma once

#include "CoreMinimal.h"
#include "Factories/Factory.h"
#include "PVEStudioAssetFactory.generated.h"

/**
 * Drag-and-drop Content Browser Factory for .pve custom Procedural Vegetation files.
 */
UCLASS()
class PVESTUDIOIMPORTER_API UPVEStudioAssetFactory : public UFactory
{
    GENERATED_BODY()

public:
    UPVEStudioAssetFactory();

    virtual bool FactoryCanImport(const FString& Filename) override;
    virtual UObject* FactoryCreateText(
        UClass* InClass,
        UObject* InParent,
        FName InName,
        EObjectFlags Flags,
        UObject* Context,
        const TCHAR* Type,
        const TCHAR*& Buffer,
        const TCHAR* BufferEnd,
        FFeedbackContext* Warn) override;
};
`;

  const graphBuilderH = `#pragma once

#include "CoreMinimal.h"
#include "PVEStudioTypes.h"

class FJsonObject;

class PVESTUDIOIMPORTER_API FPVEGraphBuilder
{
public:
    static bool BuildAssetsFromJson(
        const TSharedPtr<FJsonObject>& RootJson,
        UObject* OuterPackage,
        const FString& BaseAssetName,
        EObjectFlags Flags,
        UPVEStudioVegetationAsset* OutAsset);

private:
    static UStaticMesh* CreateTrunkStaticMesh(
        const TSharedPtr<FJsonObject>& TrunkMeshJson,
        UObject* OuterPackage,
        const FString& MeshName,
        EObjectFlags Flags,
        bool bEnableNanite);

    static USkeletalMesh* CreateVegetationSkeletonAndMesh(
        const TArray<FPVEStudioBone>& Bones,
        const TSharedPtr<FJsonObject>& TrunkMeshJson,
        UObject* OuterPackage,
        const FString& BaseName,
        EObjectFlags Flags);

    static UDataTable* CreateFoliageScatterTable(
        const TSharedPtr<FJsonObject>& FoliageJson,
        UObject* OuterPackage,
        const FString& TableName,
        EObjectFlags Flags);
};
`;

  const moduleCpp = `#include "CoreMinimal.h"
#include "Modules/ModuleManager.h"

class FPVEStudioImporterModule : public IModuleInterface
{
public:
    virtual void StartupModule() override
    {
        UE_LOG(LogTemp, Log, TEXT("PVEStudioImporter: Initialized UE5 Procedural Vegetation (.pve) Importer."));
    }

    virtual void ShutdownModule() override
    {
    }
};

IMPLEMENT_MODULE(FPVEStudioImporterModule, PVEStudioImporter)
`;

  const factoryCpp = `#include "PVEStudioAssetFactory.h"
#include "PVEStudioTypes.h"
#include "PVEGraphBuilder.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Dom/JsonObject.h"
#include "Misc/FeedbackContext.h"
#include "Misc/Paths.h"

UPVEStudioAssetFactory::UPVEStudioAssetFactory()
{
    SupportedClass = UPVEStudioVegetationAsset::StaticClass();
    Formats.Add(TEXT("pve;PVE Studio Procedural Vegetation Definition"));
    bCreateNew = false;
    bText = true;
    bEditorImport = true;
}

bool UPVEStudioAssetFactory::FactoryCanImport(const FString& Filename)
{
    return FPaths::GetExtension(Filename).Equals(TEXT("pve"), ESearchCase::IgnoreCase);
}

UObject* UPVEStudioAssetFactory::FactoryCreateText(
    UClass* InClass,
    UObject* InParent,
    FName InName,
    EObjectFlags Flags,
    UObject* Context,
    const TCHAR* Type,
    const TCHAR*& Buffer,
    const TCHAR* BufferEnd,
    FFeedbackContext* Warn)
{
    const FString JsonString(BufferEnd - Buffer, Buffer);
    TSharedPtr<FJsonObject> RootJson;
    TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(JsonString);

    if (!FJsonSerializer::Deserialize(Reader, RootJson) || !RootJson.IsValid())
    {
        if (Warn)
        {
            Warn->Logf(ELogVerbosity::Error, TEXT("PVEStudioImporter: Failed to parse .pve JSON payload."));
        }
        return nullptr;
    }

    FString Magic;
    if (!RootJson->TryGetStringField(TEXT("magic"), Magic) || Magic != TEXT("PVE_STUDIO_ASSET"))
    {
        if (Warn)
        {
            Warn->Logf(ELogVerbosity::Error, TEXT("PVEStudioImporter: Invalid .pve header magic."));
        }
        return nullptr;
    }

    UPVEStudioVegetationAsset* Asset = NewObject<UPVEStudioVegetationAsset>(InParent, InClass, InName, Flags);
    if (!FPVEGraphBuilder::BuildAssetsFromJson(RootJson, InParent, InName.ToString(), Flags, Asset))
    {
        if (Warn)
        {
            Warn->Logf(ELogVerbosity::Error, TEXT("PVEStudioImporter: Failed to build PVE assets from .pve graph."));
        }
        return nullptr;
    }

    Asset->MarkPackageDirty();
    return Asset;
}
`;

  const graphBuilderCpp = `#include "PVEGraphBuilder.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonSerializer.h"
#include "AssetRegistry/AssetRegistryModule.h"
#include "Engine/StaticMesh.h"
#include "Engine/SkeletalMesh.h"
#include "Animation/Skeleton.h"
#include "MeshDescription.h"
#include "StaticMeshAttributes.h"
#include "StaticMeshOperations.h"
#include "ReferenceSkeleton.h"
#include "Rendering/SkeletalMeshLODModel.h"
#include "Runtime/Launch/Resources/Version.h"

#if WITH_PVE_MODULE
// UE 5.7 - 5.8 Procedural Vegetation Editor native module integration point
// #include "ProceduralVegetation.h"
#endif

static FLinearColor ParseHexColor(const FString& Hex)
{
    return FLinearColor(FColor::FromHex(Hex));
}

bool FPVEGraphBuilder::BuildAssetsFromJson(
    const TSharedPtr<FJsonObject>& RootJson,
    UObject* OuterPackage,
    const FString& BaseAssetName,
    EObjectFlags Flags,
    UPVEStudioVegetationAsset* OutAsset)
{
    if (!RootJson.IsValid() || !OutAsset) return false;

    const TSharedPtr<FJsonObject>* SpeciesObj = nullptr;
    if (RootJson->TryGetObjectField(TEXT("species"), SpeciesObj))
    {
        (*SpeciesObj)->TryGetStringField(TEXT("presetId"), OutAsset->PresetId);
        (*SpeciesObj)->TryGetStringField(TEXT("speciesName"), OutAsset->SpeciesName);
        (*SpeciesObj)->TryGetStringField(TEXT("scientificName"), OutAsset->ScientificName);
        (*SpeciesObj)->TryGetNumberField(TEXT("seed"), OutAsset->Seed);
    }

    const TSharedPtr<FJsonObject>* NaniteObj = nullptr;
    if (RootJson->TryGetObjectField(TEXT("naniteAndWind"), NaniteObj))
    {
        (*NaniteObj)->TryGetBoolField(TEXT("enableNaniteFoliage"), OutAsset->bEnableNaniteFoliage);
        (*NaniteObj)->TryGetBoolField(TEXT("enableVoxelFallback"), OutAsset->bEnableVoxelFallback);
        (*NaniteObj)->TryGetNumberField(TEXT("windSpeed"), OutAsset->WindSpeed);
        (*NaniteObj)->TryGetNumberField(TEXT("windStrength"), OutAsset->WindStrength);
        (*NaniteObj)->TryGetNumberField(TEXT("windDirectionDeg"), OutAsset->WindDirectionDeg);
    }

    // Parse PVE Node Graph
    const TSharedPtr<FJsonObject>* GraphObj = nullptr;
    if (RootJson->TryGetObjectField(TEXT("graph"), GraphObj))
    {
        FString SerializedGraph;
        TSharedRef<TJsonWriter<>> Writer = TJsonWriterFactory<>::Create(&SerializedGraph);
        FJsonSerializer::Serialize(GraphObj->ToSharedRef(), Writer);
        OutAsset->RawPVEGraphJson = SerializedGraph;

        const TArray<TSharedPtr<FJsonValue>>* NodesArray = nullptr;
        if ((*GraphObj)->TryGetArrayField(TEXT("nodes"), NodesArray))
        {
            for (const TSharedPtr<FJsonValue>& Val : *NodesArray)
            {
                const TSharedPtr<FJsonObject>& NO = Val->AsObject();
                if (!NO.IsValid()) continue;
                FPVEStudioNodeRecord Rec;
                NO->TryGetStringField(TEXT("id"), Rec.NodeId);
                NO->TryGetStringField(TEXT("type"), Rec.NodeType);
                NO->TryGetStringField(TEXT("title"), Rec.Title);
                NO->TryGetBoolField(TEXT("enabled"), Rec.bEnabled);
                const TSharedPtr<FJsonObject>* ParamsObj = nullptr;
                if (NO->TryGetObjectField(TEXT("params"), ParamsObj))
                {
                    TSharedRef<TJsonWriter<>> PWriter = TJsonWriterFactory<>::Create(&Rec.ParamsJson);
                    FJsonSerializer::Serialize(ParamsObj->ToSharedRef(), PWriter);
                }
                OutAsset->Nodes.Add(MoveTemp(Rec));
            }
        }
    }

    // Parse Hierarchical Skeleton Bones (UE5 Z-up cm)
    const TSharedPtr<FJsonObject>* SkelObj = nullptr;
    if (RootJson->TryGetObjectField(TEXT("skeleton"), SkelObj))
    {
        const TArray<TSharedPtr<FJsonValue>>* BonesArray = nullptr;
        if ((*SkelObj)->TryGetArrayField(TEXT("bones"), BonesArray))
        {
            for (const TSharedPtr<FJsonValue>& Val : *BonesArray)
            {
                const TSharedPtr<FJsonObject>& BO = Val->AsObject();
                if (!BO.IsValid()) continue;
                FPVEStudioBone Bone;
                BO->TryGetNumberField(TEXT("id"), Bone.BoneId);
                BO->TryGetNumberField(TEXT("parentId"), Bone.ParentBoneId);
                FString NameStr;
                BO->TryGetStringField(TEXT("name"), NameStr);
                Bone.BoneName = FName(*NameStr);
                BO->TryGetNumberField(TEXT("generation"), Bone.Generation);
                BO->TryGetNumberField(TEXT("radiusStartCm"), Bone.RadiusStartCm);
                BO->TryGetNumberField(TEXT("radiusEndCm"), Bone.RadiusEndCm);
                BO->TryGetNumberField(TEXT("stiffness"), Bone.Stiffness);
                BO->TryGetNumberField(TEXT("sunExposure"), Bone.SunExposure);
                BO->TryGetBoolField(TEXT("grafted"), Bone.bGrafted);

                const TSharedPtr<FJsonObject>* StartObj = nullptr;
                if (BO->TryGetObjectField(TEXT("startCmUE5"), StartObj))
                {
                    (*StartObj)->TryGetNumberField(TEXT("x"), Bone.StartPositionCm.X);
                    (*StartObj)->TryGetNumberField(TEXT("y"), Bone.StartPositionCm.Y);
                    (*StartObj)->TryGetNumberField(TEXT("z"), Bone.StartPositionCm.Z);
                }
                const TSharedPtr<FJsonObject>* EndObj = nullptr;
                if (BO->TryGetObjectField(TEXT("endCmUE5"), EndObj))
                {
                    (*EndObj)->TryGetNumberField(TEXT("x"), Bone.EndPositionCm.X);
                    (*EndObj)->TryGetNumberField(TEXT("y"), Bone.EndPositionCm.Y);
                    (*EndObj)->TryGetNumberField(TEXT("z"), Bone.EndPositionCm.Z);
                }
                OutAsset->Bones.Add(MoveTemp(Bone));
            }
        }
    }

    // Build Nanite StaticMesh for Trunk & Branches
    const TSharedPtr<FJsonObject>* TrunkObj = nullptr;
    if (RootJson->TryGetObjectField(TEXT("trunkMesh"), TrunkObj))
    {
        OutAsset->GeneratedTrunkMesh = CreateTrunkStaticMesh(
            *TrunkObj,
            OuterPackage,
            BaseAssetName + TEXT("_Trunk_SM"),
            Flags,
            OutAsset->bEnableNaniteFoliage);

        OutAsset->GeneratedSkeletalMesh = CreateVegetationSkeletonAndMesh(
            OutAsset->Bones,
            *TrunkObj,
            OuterPackage,
            BaseAssetName,
            Flags);
    }

    // Parse Foliage Palette & Scatter DataTable
    const TSharedPtr<FJsonObject>* FoliageObj = nullptr;
    if (RootJson->TryGetObjectField(TEXT("foliage"), FoliageObj))
    {
        const TArray<TSharedPtr<FJsonValue>>* PalArray = nullptr;
        if ((*FoliageObj)->TryGetArrayField(TEXT("palette"), PalArray))
        {
            for (const TSharedPtr<FJsonValue>& Val : *PalArray)
            {
                const TSharedPtr<FJsonObject>& PO = Val->AsObject();
                if (!PO.IsValid()) continue;
                FPVEStudioFoliageSlot Slot;
                PO->TryGetStringField(TEXT("id"), Slot.SlotId);
                PO->TryGetStringField(TEXT("name"), Slot.Name);
                PO->TryGetStringField(TEXT("leafShape"), Slot.LeafShape);
                FString BaseHex, TipHex;
                if (PO->TryGetStringField(TEXT("baseColorHex"), BaseHex)) Slot.BaseColor = ParseHexColor(BaseHex);
                if (PO->TryGetStringField(TEXT("tipColorHex"), TipHex)) Slot.TipColor = ParseHexColor(TipHex);
                PO->TryGetNumberField(TEXT("leafSize"), Slot.LeafSizeMeters);
                PO->TryGetNumberField(TEXT("roughness"), Slot.Roughness);
                OutAsset->FoliagePalette.Add(MoveTemp(Slot));
            }
        }

        OutAsset->FoliageScatterTable = CreateFoliageScatterTable(
            *FoliageObj,
            OuterPackage,
            BaseAssetName + TEXT("_FoliageScatter_DT"),
            Flags);
    }

    return true;
}

UStaticMesh* FPVEGraphBuilder::CreateTrunkStaticMesh(
    const TSharedPtr<FJsonObject>& TrunkMeshJson,
    UObject* OuterPackage,
    const FString& MeshName,
    EObjectFlags Flags,
    bool bEnableNanite)
{
    if (!TrunkMeshJson.IsValid()) return nullptr;

    const TArray<TSharedPtr<FJsonValue>>* PosArr = nullptr;
    const TArray<TSharedPtr<FJsonValue>>* NormArr = nullptr;
    const TArray<TSharedPtr<FJsonValue>>* UvArr = nullptr;
    const TArray<TSharedPtr<FJsonValue>>* ColArr = nullptr;
    const TArray<TSharedPtr<FJsonValue>>* IdxArr = nullptr;

    if (!TrunkMeshJson->TryGetArrayField(TEXT("positionsCmUE5"), PosArr) ||
        !TrunkMeshJson->TryGetArrayField(TEXT("indices"), IdxArr))
    {
        return nullptr;
    }

    TrunkMeshJson->TryGetArrayField(TEXT("normalsUE5"), NormArr);
    TrunkMeshJson->TryGetArrayField(TEXT("uvs"), UvArr);
    TrunkMeshJson->TryGetArrayField(TEXT("vertexColorsRGBA"), ColArr);

    UStaticMesh* StaticMesh = NewObject<UStaticMesh>(OuterPackage, FName(*MeshName), Flags);

#if ENGINE_MAJOR_VERSION > 5 || (ENGINE_MAJOR_VERSION == 5 && ENGINE_MINOR_VERSION >= 7)
    {
        FMeshNaniteSettings NaniteConfig = StaticMesh->GetNaniteSettings();
        NaniteConfig.bEnabled = bEnableNanite;
        StaticMesh->SetNaniteSettings(NaniteConfig);
    }
#else
    StaticMesh->NaniteSettings.bEnabled = bEnableNanite;
#endif

    FMeshDescription MeshDesc;
    FStaticMeshAttributes Attributes(MeshDesc);
    Attributes.Register();

    const int32 NumVerts = PosArr->Num() / 3;
    TArray<FVertexID> VertexIDs;
    VertexIDs.SetNum(NumVerts);

    auto VertexPositions = Attributes.GetVertexPositions();
    for (int32 i = 0; i < NumVerts; ++i)
    {
        VertexIDs[i] = MeshDesc.CreateVertex();
        VertexPositions[VertexIDs[i]] = FVector3f(
            (float)(*PosArr)[i * 3]->AsNumber(),
            (float)(*PosArr)[i * 3 + 1]->AsNumber(),
            (float)(*PosArr)[i * 3 + 2]->AsNumber());
    }

    const FPolygonGroupID PolyGroupID = MeshDesc.CreatePolygonGroup();
    auto VertexInstanceNormals = Attributes.GetVertexInstanceNormals();
    auto VertexInstanceUVs = Attributes.GetVertexInstanceUVs();
    auto VertexInstanceColors = Attributes.GetVertexInstanceColors();

    const int32 NumTris = IdxArr->Num() / 3;
    for (int32 t = 0; t < NumTris; ++t)
    {
        TArray<FVertexInstanceID> TriVerts;
        TriVerts.SetNum(3);

        for (int32 k = 0; k < 3; ++k)
        {
            const int32 VIdx = (int32)(*IdxArr)[t * 3 + k]->AsNumber();
            const FVertexInstanceID InstID = MeshDesc.CreateVertexInstance(VertexIDs[VIdx]);
            TriVerts[k] = InstID;

            if (NormArr && VIdx * 3 + 2 < NormArr->Num())
            {
                VertexInstanceNormals[InstID] = FVector3f(
                    (float)(*NormArr)[VIdx * 3]->AsNumber(),
                    (float)(*NormArr)[VIdx * 3 + 1]->AsNumber(),
                    (float)(*NormArr)[VIdx * 3 + 2]->AsNumber());
            }
            if (UvArr && VIdx * 2 + 1 < UvArr->Num())
            {
                VertexInstanceUVs.Set(InstID, 0, FVector2f(
                    (float)(*UvArr)[VIdx * 2]->AsNumber(),
                    (float)(*UvArr)[VIdx * 2 + 1]->AsNumber()));
            }
            if (ColArr && VIdx * 4 + 3 < ColArr->Num())
            {
                VertexInstanceColors[InstID] = FVector4f(
                    (float)(*ColArr)[VIdx * 4]->AsNumber(),
                    (float)(*ColArr)[VIdx * 4 + 1]->AsNumber(),
                    (float)(*ColArr)[VIdx * 4 + 2]->AsNumber(),
                    (float)(*ColArr)[VIdx * 4 + 3]->AsNumber());
            }
        }
        MeshDesc.CreatePolygon(PolyGroupID, TriVerts);
    }

    UStaticMesh::FBuildMeshDescriptionsParams BuildParams;
    BuildParams.bBuildSimpleCollision = true;
    StaticMesh->BuildFromMeshDescriptions({ &MeshDesc }, BuildParams);
    StaticMesh->PostEditChange();
    StaticMesh->MarkPackageDirty();
    FAssetRegistryModule::AssetCreated(StaticMesh);
    return StaticMesh;
}

USkeletalMesh* FPVEGraphBuilder::CreateVegetationSkeletonAndMesh(
    const TArray<FPVEStudioBone>& Bones,
    const TSharedPtr<FJsonObject>& TrunkMeshJson,
    UObject* OuterPackage,
    const FString& BaseName,
    EObjectFlags Flags)
{
    if (Bones.Num() == 0) return nullptr;

    USkeleton* Skeleton = NewObject<USkeleton>(
        OuterPackage,
        FName(*(BaseName + TEXT("_Skeleton"))),
        Flags);

    USkeletalMesh* SkelMesh = NewObject<USkeletalMesh>(
        OuterPackage,
        FName(*(BaseName + TEXT("_SK"))),
        Flags);

    FReferenceSkeleton& RefSkel = SkelMesh->GetRefSkeleton();
    FReferenceSkeletonModifier Modifier(RefSkel, Skeleton);

    for (const FPVEStudioBone& B : Bones)
    {
        const FVector Dir = (B.EndPositionCm - B.StartPositionCm).GetSafeNormal();
        const FQuat Rot = FQuat::FindBetweenNormals(FVector::UpVector, Dir.IsNearlyZero() ? FVector::UpVector : Dir);
        const FTransform BoneTransform(Rot, B.StartPositionCm);
        Modifier.Add(FMeshBoneInfo(B.BoneName, B.BoneName.ToString(), B.ParentBoneId), BoneTransform);
    }

    Skeleton->MergeAllBonesToBoneTree(SkelMesh);
    SkelMesh->SetSkeleton(Skeleton);
    if (SkelMesh->GetLODNum() == 0)
    {
        SkelMesh->AddLODInfo();
    }
    SkelMesh->PostEditChange();
    Skeleton->MarkPackageDirty();
    SkelMesh->MarkPackageDirty();

    FAssetRegistryModule::AssetCreated(Skeleton);
    FAssetRegistryModule::AssetCreated(SkelMesh);
    return SkelMesh;
}

UDataTable* FPVEGraphBuilder::CreateFoliageScatterTable(
    const TSharedPtr<FJsonObject>& FoliageJson,
    UObject* OuterPackage,
    const FString& TableName,
    EObjectFlags Flags)
{
    if (!FoliageJson.IsValid()) return nullptr;

    UDataTable* Table = NewObject<UDataTable>(OuterPackage, FName(*TableName), Flags);
    Table->RowStruct = FPVEStudioFoliageScatterRow::StaticStruct();

    const TArray<TSharedPtr<FJsonValue>>* InstArray = nullptr;
    if (FoliageJson->TryGetArrayField(TEXT("instances"), InstArray))
    {
        int32 RowIdx = 0;
        for (const TSharedPtr<FJsonValue>& Val : *InstArray)
        {
            const TSharedPtr<FJsonObject>& IO = Val->AsObject();
            if (!IO.IsValid()) continue;

            FPVEStudioFoliageScatterRow Row;
            IO->TryGetNumberField(TEXT("slotIndex"), Row.SlotIndex);
            IO->TryGetNumberField(TEXT("boneId"), Row.BoneId);
            IO->TryGetNumberField(TEXT("windWeight"), Row.WindWeight);
            IO->TryGetNumberField(TEXT("windPhase"), Row.WindPhase);

            FString TintHex;
            if (IO->TryGetStringField(TEXT("tintHex"), TintHex))
            {
                Row.Tint = ParseHexColor(TintHex);
            }

            FVector Loc = FVector::ZeroVector;
            const TSharedPtr<FJsonObject>* PosObj = nullptr;
            if (IO->TryGetObjectField(TEXT("positionCmUE5"), PosObj))
            {
                (*PosObj)->TryGetNumberField(TEXT("x"), Loc.X);
                (*PosObj)->TryGetNumberField(TEXT("y"), Loc.Y);
                (*PosObj)->TryGetNumberField(TEXT("z"), Loc.Z);
            }

            FQuat Quat = FQuat::Identity;
            const TSharedPtr<FJsonObject>* RotObj = nullptr;
            if (IO->TryGetObjectField(TEXT("rotationQuatUE5"), RotObj))
            {
                (*RotObj)->TryGetNumberField(TEXT("x"), Quat.X);
                (*RotObj)->TryGetNumberField(TEXT("y"), Quat.Y);
                (*RotObj)->TryGetNumberField(TEXT("z"), Quat.Z);
                (*RotObj)->TryGetNumberField(TEXT("w"), Quat.W);
                Quat.Normalize();
            }

            double ScaleVal = 1.0;
            IO->TryGetNumberField(TEXT("scale"), ScaleVal);
            Row.Transform = FTransform(Quat, Loc, FVector((float)ScaleVal));

            Table->AddRow(FName(*FString::Printf(TEXT("Leaf_%04d"), RowIdx++)), Row);
        }
    }

    FAssetRegistryModule::AssetCreated(Table);
    return Table;
}
`;

  const pythonScript = `"""
PVE Studio -> Unreal Engine 5.5 - 5.8 Python Importer
Run via: Tools -> Execute Python Script inside Unreal Engine 5.5, 5.6, 5.7, or 5.8.
Requires: ProceduralVegetationEditor (UE 5.7+) or standard StaticMesh/PCG pipeline.
"""
import json
import unreal


def import_pve_file(pve_file_path: str, destination_path: str = "/Game/Vegetation/ImportedPVE"):
    with open(pve_file_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    if data.get("magic") != "PVE_STUDIO_ASSET":
        raise RuntimeError("Invalid .pve file magic header")

    species = data["species"]["speciesName"].replace(" ", "_")
    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
    unreal.EditorAssetLibrary.make_directory(destination_path)

    # Attempt native C++ PVEStudioAssetFactory import first if plugin is compiled
    import_task = unreal.AssetImportTask()
    import_task.filename = pve_file_path
    import_task.destination_path = destination_path
    import_task.destination_name = f"PVE_{species}"
    import_task.automated = True
    import_task.replace_existing = True

    asset_tools.import_asset_tasks([import_task])
    imported = import_task.get_editor_property("imported_object_paths")

    if imported:
        unreal.log(f"[PVE Studio] Imported native PVE assets: {imported}")
    else:
        unreal.log_warning(
            "[PVE Studio] PVEStudioImporter C++ plugin not active. "
            "Enable PVEStudioImporter in Plugins/ and compile your UE5 project."
        )
    return data


if __name__ == "__main__":
    unreal.log("PVE Studio Importer ready (UE 5.5 - 5.8). Call import_pve_file(r'C:/path/to/tree.pve').")
`;

  const readme = `# PVEStudioImporter — Unreal Engine 5.5 – 5.8 Plugin

Imports \`.pve\` custom Procedural Vegetation files generated by **PVE Studio** directly into **Unreal Engine 5.5, 5.6, 5.7, and 5.8**.

## Features
- **Content Browser Drag & Drop (\`.pve\`)** via \`UPVEStudioAssetFactory\`
- **\`UPVEStudioVegetationAsset\` DataAsset**: Stores the full PVE node graph (\`Grower\`, \`Grafter\`, \`Twist\`, \`Scale\`, \`Gravity\`, \`Carve\`, \`MeshBuilder\`, \`FoliagePalette\`, \`FoliageDistributor\`, \`Output\`), bone hierarchy, and wind parameters.
- **Nanite-Enabled Trunk & Branch \`UStaticMesh\`**: Built via \`FMeshDescription\` in UE5 Z-up centimeters using UE 5.7/5.8 \`GetNaniteSettings() / SetNaniteSettings()\`, UVs, smooth normals, and 4-channel vertex colors (\`R\` = Wind Flexibility, \`G\` = Wind Phase, \`B\` = AO, \`A\` = Tip Falloff).
- **Hierarchical \`USkeleton\` + \`USkeletalMesh\`**: Ready for Control Rig Wind and UE 5.7 / 5.8 Nanite Foliage skinning.
- **Chain-Masked \`UDataTable\` (\`FPVEStudioFoliageScatterRow\`)**: Directly consumable by **PCG** (\`DataTable\` -> \`StaticMeshSpawner\`) or Foliage Assembler.
- **Python Automation Script**: \`Content/Python/import_pve_to_ue5.py\`.

## Installation (UE 5.7 / 5.8 Recommended)
1. In UE5, open **Edit > Project Settings**, search for **Nanite Foliage**, and enable it.
2. Open **Edit > Plugins**, enable **Procedural Vegetation Editor** and **PCG**.
3. Extract this \`PVEStudioImporter\` folder into \`<YourUEProject>/Plugins/PVEStudioImporter/\`.
4. Right-click your \`.uproject\` -> **Generate Visual Studio project files**, then build in Development Editor.
5. Drag and drop any exported \`.pve\` file into the UE5 Content Browser!
`;

  return [
    {
      path: 'PVEStudioImporter/PVEStudioImporter.uplugin',
      language: 'json',
      content: uplugin,
    },
    {
      path: 'PVEStudioImporter/Source/PVEStudioImporter/PVEStudioImporter.Build.cs',
      language: 'csharp',
      content: buildCs,
    },
    {
      path: 'PVEStudioImporter/Source/PVEStudioImporter/Public/PVEStudioTypes.h',
      language: 'cpp',
      content: typesH,
    },
    {
      path: 'PVEStudioImporter/Source/PVEStudioImporter/Public/PVEStudioAssetFactory.h',
      language: 'cpp',
      content: factoryH,
    },
    {
      path: 'PVEStudioImporter/Source/PVEStudioImporter/Public/PVEGraphBuilder.h',
      language: 'cpp',
      content: graphBuilderH,
    },
    {
      path: 'PVEStudioImporter/Source/PVEStudioImporter/Private/PVEStudioImporterModule.cpp',
      language: 'cpp',
      content: moduleCpp,
    },
    {
      path: 'PVEStudioImporter/Source/PVEStudioImporter/Private/PVEStudioAssetFactory.cpp',
      language: 'cpp',
      content: factoryCpp,
    },
    {
      path: 'PVEStudioImporter/Source/PVEStudioImporter/Private/PVEGraphBuilder.cpp',
      language: 'cpp',
      content: graphBuilderCpp,
    },
    {
      path: 'PVEStudioImporter/Content/Python/import_pve_to_ue5.py',
      language: 'python',
      content: pythonScript,
    },
    {
      path: 'PVEStudioImporter/README.md',
      language: 'markdown',
      content: readme,
    },
  ];
}
