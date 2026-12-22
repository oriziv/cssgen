export interface ExportedVariable {
  id: string;
  name: string;
  description: string;
  resolvedType: VariableResolvedDataType;
  scopes: VariableScope[];
  codeSyntax: Variable['codeSyntax'];
  valuesByMode: { [modeId: string]: VariableValue };
}

export interface ExportedVariableCollection {
  id: string;
  name: string;
  defaultModeId: string;
  modes: VariableCollection['modes'];
  isExtension: boolean;
  variables: ExportedVariable[];
}

export async function exportVariableCollections(): Promise<ExportedVariableCollection[]> {
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  return Promise.all(collections.map(async collection => {
    const variables = await Promise.all(collection.variableIds.map(async id => {
      const variable = await figma.variables.getVariableByIdAsync(id);
      if (!variable) {
        throw new Error(`Variable ${id} in collection "${collection.name}" could not be loaded.`);
      }
      const valuesByMode = collection.isExtension
        ? await variable.valuesByModeForCollectionAsync(collection)
        : variable.valuesByMode;
      return {
        id: variable.id,
        name: variable.name,
        description: variable.description,
        resolvedType: variable.resolvedType,
        scopes: variable.scopes,
        codeSyntax: variable.codeSyntax,
        valuesByMode
      };
    }));

    return {
      id: collection.id,
      name: collection.name,
      defaultModeId: collection.defaultModeId,
      modes: collection.modes,
      isExtension: collection.isExtension,
      variables
    };
  }));
}
